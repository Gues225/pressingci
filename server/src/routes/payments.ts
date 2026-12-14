import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
import { resolveShop, shopFilter } from "../shopScope";
import { toCsv } from "../csv";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate, resolveShop);

const paymentSchema = z.object({
  orderId: z.string().min(1),
  amount: z.number().positive().finite(),
  method: z.enum(["ESPECES", "CARTE", "MOBILE_MONEY"]),
});

// Thrown inside the transaction so the read-check-write stays atomic; the
// route turns it into the matching HTTP response.
class PaymentError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

router.post("/", async (req, res) => {
  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const scope = shopFilter(req);
  let payment;
  try {
    payment = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: parsed.data.orderId, ...scope },
        include: { items: true, payments: true },
      });
      if (!order) throw new PaymentError(404, "Commande introuvable");
      if (order.status === "ANNULE") {
        throw new PaymentError(409, "Impossible d'encaisser une commande annulée");
      }

      const total = order.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const paid = order.payments.reduce((sum, p) => sum + p.amount, 0);
      const remaining = total - paid;
      if (remaining <= 0) {
        throw new PaymentError(409, "Cette commande est déjà entièrement payée");
      }
      // Tolerance keeps a legitimate "pay the exact remainder" from being
      // rejected by floating-point noise on non-round totals.
      if (parsed.data.amount > remaining + 0.01) {
        throw new PaymentError(
          409,
          `Montant supérieur au reste dû (${remaining.toFixed(0)} F)`
        );
      }

      const session = await tx.cashSession.findFirst({
        where: { shopId: order.shopId, closedAt: null },
        orderBy: { openedAt: "desc" },
        select: { id: true },
      });

      return tx.payment.create({
        data: {
          ...parsed.data,
          // Attach to the drawer that is open right now, if any: this is what
          // the closing screen compares against the counted cash. A payment
          // taken while no session is open simply has no session.
          cashSessionId: session?.id ?? null,
        },
        include: { order: true },
      });
    });
  } catch (err) {
    if (err instanceof PaymentError) return res.status(err.status).json({ error: err.message });
    throw err;
  }

  await logActivity({
    employeeId: req.auth!.id,
    shopId: payment.order.shopId,
    action: "PAYMENT_RECORDED",
    entityType: "Payment",
    entityId: payment.id,
    details: `${payment.order.reference}: ${payment.amount} F (${payment.method})`,
  });
  res.status(201).json(payment);
});

router.get("/export", authorize("ADMIN", "GERANT"), async (req, res) => {
  const from = typeof req.query.from === "string" ? new Date(req.query.from) : undefined;
  const to = typeof req.query.to === "string" ? new Date(req.query.to) : undefined;

  const payments = await prisma.payment.findMany({
    // Payment has no shopId of its own: it belongs to the shop of its order.
    where: { order: shopFilter(req), createdAt: { gte: from, lte: to } },
    include: { order: { include: { client: true } } },
    orderBy: { createdAt: "asc" },
  });

  const rows = payments.map((p) => [
    p.createdAt.toLocaleDateString("fr-FR"),
    p.order.reference,
    p.order.client.name,
    p.amount,
    p.method,
  ]);

  const csv = toCsv(["Date", "Commande", "Client", "Montant", "Méthode"], rows);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="paiements.csv"');
  res.send(csv);
});

router.get("/order/:orderId", async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.orderId, ...shopFilter(req) },
    select: { id: true },
  });
  if (!order) return res.status(404).json({ error: "Commande introuvable" });

  const payments = await prisma.payment.findMany({
    where: { orderId: order.id },
    orderBy: { createdAt: "desc" },
  });
  res.json(payments);
});

export default router;
