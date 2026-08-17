import { Router } from "express";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";

const router = Router();
router.use(authenticate);

router.get("/summary", async (_req, res) => {
  const [orders, clientCount] = await Promise.all([
    prisma.order.findMany({
      include: { items: true, payments: true, client: true },
    }),
    prisma.client.count(),
  ]);

  const now = new Date();
  const statusCounts: Record<string, number> = {};
  let totalRevenue = 0;
  let totalDue = 0;
  let overdueCount = 0;
  const overdueOrders: { reference: string; clientName: string; dueDate: string }[] = [];

  for (const order of orders) {
    statusCounts[order.status] = (statusCounts[order.status] || 0) + 1;

    const total = order.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const paid = order.payments.reduce((sum, p) => sum + p.amount, 0);
    totalRevenue += paid;
    totalDue += Math.max(total - paid, 0);

    const isOpen = order.status !== "LIVRE" && order.status !== "ANNULE";
    if (isOpen && order.dueDate && order.dueDate < now) {
      overdueCount += 1;
      overdueOrders.push({
        reference: order.reference,
        clientName: order.client.name,
        dueDate: order.dueDate.toISOString(),
      });
    }
  }

  const revenueByDay: { date: string; amount: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date(now);
    day.setDate(day.getDate() - i);
    const dayKey = day.toISOString().slice(0, 10);
    const amount = orders
      .flatMap((o) => o.payments)
      .filter((p) => p.createdAt.toISOString().slice(0, 10) === dayKey)
      .reduce((sum, p) => sum + p.amount, 0);
    revenueByDay.push({ date: dayKey, amount });
  }

  res.json({
    totalOrders: orders.length,
    totalClients: clientCount,
    totalRevenue,
    totalDue,
    overdueCount,
    overdueOrders: overdueOrders.slice(0, 10),
    statusCounts,
    revenueByDay,
  });
});

export default router;
