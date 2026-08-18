import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
import { toCsv } from "../csv";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate);

const paymentSchema = z.object({
  orderId: z.string().min(1),
  amount: z.number().positive(),
  method: z.enum(["ESPECES", "CARTE", "MOBILE_MONEY"]),
});

router.post("/", async (req, res) => {
  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const payment = await prisma.payment.create({ data: parsed.data, include: { order: true } });
  await logActivity({
    employeeId: req.auth!.id,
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
    where: { createdAt: { gte: from, lte: to } },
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
  const payments = await prisma.payment.findMany({
    where: { orderId: req.params.orderId },
    orderBy: { createdAt: "desc" },
  });
  res.json(payments);
});

export default router;
