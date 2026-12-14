import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
import { resolveShop, requireShop, shopFilter } from "../shopScope";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate, resolveShop);

const openSchema = z.object({
  openingFloat: z.number().min(0).finite().default(0),
});

const closeSchema = z.object({
  countedCash: z.number().min(0).finite(),
  note: z.string().max(500).optional(),
});

// Local calendar day, for the same reason as dashboard.ts: toISOString() is
// UTC and would move late-evening takings to the previous day in any timezone
// ahead of UTC.
function startOfLocalDay(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sumByMethod(payments: { amount: number; method: string }[]) {
  const byMethod: Record<string, number> = { ESPECES: 0, CARTE: 0, MOBILE_MONEY: 0 };
  for (const payment of payments) {
    byMethod[payment.method] = (byMethod[payment.method] ?? 0) + payment.amount;
  }
  return {
    byMethod,
    total: payments.reduce((sum, payment) => sum + payment.amount, 0),
    count: payments.length,
  };
}

async function openSessionFor(shopId: string) {
  return prisma.cashSession.findFirst({
    where: { shopId, closedAt: null },
    orderBy: { openedAt: "desc" },
    include: {
      employee: { select: { id: true, name: true } },
      payments: {
        include: { order: { select: { id: true, reference: true, client: { select: { name: true } } } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

// What the Caisse screen needs to render its current state: the open drawer
// (if any) plus today's takings per method, so a shop that never opens a
// session still sees its cash position.
router.get("/current", async (req, res) => {
  const shopId = await requireShop(req, res);
  if (!shopId) return;

  const [session, todayPayments] = await Promise.all([
    openSessionFor(shopId),
    prisma.payment.findMany({
      where: {
        order: { shopId },
        createdAt: { gte: startOfLocalDay() },
      },
      include: { order: { select: { id: true, reference: true, client: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  res.json({
    session,
    sessionTotals: session ? sumByMethod(session.payments) : null,
    expectedCash: session
      ? session.openingFloat + sumByMethod(session.payments).byMethod.ESPECES
      : null,
    today: { ...sumByMethod(todayPayments), payments: todayPayments },
  });
});

// Closed drawers, newest first, with their own totals so the history can show
// the écart between expected and counted cash without a second request.
router.get("/sessions", authorize("ADMIN", "GERANT"), async (req, res) => {
  const page = Math.max(1, req.query.page ? Number(req.query.page) : 1);
  const pageSize = req.query.pageSize ? Math.min(Number(req.query.pageSize), 100) : 20;
  const where = { ...shopFilter(req), closedAt: { not: null } };

  const [sessions, total] = await Promise.all([
    prisma.cashSession.findMany({
      where,
      include: {
        employee: { select: { id: true, name: true } },
        payments: { select: { amount: true, method: true } },
      },
      orderBy: { openedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.cashSession.count({ where }),
  ]);

  res.json({
    items: sessions.map((session) => {
      const totals = sumByMethod(session.payments);
      const expectedCash = session.openingFloat + totals.byMethod.ESPECES;
      return {
        ...session,
        payments: undefined,
        totals,
        expectedCash,
        difference: session.countedCash === null ? null : session.countedCash - expectedCash,
      };
    }),
    total,
    page,
    pageSize,
  });
});

router.post("/open", async (req, res) => {
  const shopId = await requireShop(req, res);
  if (!shopId) return;

  const parsed = openSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await prisma.cashSession.findFirst({ where: { shopId, closedAt: null } });
  if (existing) {
    return res.status(409).json({ error: "Une caisse est déjà ouverte pour cette laverie" });
  }

  const session = await prisma.cashSession.create({
    data: {
      shopId,
      employeeId: req.auth!.id,
      openingFloat: parsed.data.openingFloat,
    },
    include: { employee: { select: { id: true, name: true } } },
  });

  await logActivity({
    employeeId: req.auth!.id,
    shopId,
    action: "CASH_OPENED",
    entityType: "CashSession",
    entityId: session.id,
    details: `Fond de caisse : ${parsed.data.openingFloat} F`,
  });

  res.status(201).json(session);
});

router.post("/close", async (req, res) => {
  const shopId = await requireShop(req, res);
  if (!shopId) return;

  const parsed = closeSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const session = await openSessionFor(shopId);
  if (!session) return res.status(409).json({ error: "Aucune caisse ouverte à clôturer" });

  const totals = sumByMethod(session.payments);
  const expectedCash = session.openingFloat + totals.byMethod.ESPECES;

  const closed = await prisma.cashSession.update({
    where: { id: session.id },
    data: {
      closedAt: new Date(),
      countedCash: parsed.data.countedCash,
      note: parsed.data.note,
    },
    include: { employee: { select: { id: true, name: true } } },
  });

  const difference = parsed.data.countedCash - expectedCash;

  await logActivity({
    employeeId: req.auth!.id,
    shopId,
    action: "CASH_CLOSED",
    entityType: "CashSession",
    entityId: closed.id,
    details: `Attendu ${expectedCash} F, compté ${parsed.data.countedCash} F (écart ${difference} F)`,
  });

  res.json({ session: closed, totals, expectedCash, difference });
});

export default router;
