import { Router } from "express";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";
import { resolveShop, shopFilter } from "../shopScope";

const router = Router();
router.use(authenticate, resolveShop);

// "Today"/"this month" are business-local concepts. Comparing via
// toISOString() (UTC) would put late-evening activity into the wrong day
// whenever the server's local timezone is ahead of UTC — this app assumes
// the server runs in the same timezone as the pressing shop it serves.
function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

router.get("/summary", async (req, res) => {
  const scope = shopFilter(req);
  const [orders, clientCount, stockItems, expenses] = await Promise.all([
    prisma.order.findMany({
      where: scope,
      include: { items: true, payments: true, client: true },
    }),
    prisma.client.count({ where: scope }),
    prisma.stockItem.findMany({ where: { ...scope, active: true } }),
    prisma.expense.findMany({ where: scope }),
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
    const dayKey = localDateKey(day);
    const amount = orders
      .flatMap((o) => o.payments)
      .filter((p) => localDateKey(p.createdAt) === dayKey)
      .reduce((sum, p) => sum + p.amount, 0);
    revenueByDay.push({ date: dayKey, amount });
  }

  const lowStockItems = stockItems
    .filter((item) => item.quantity <= item.minThreshold)
    .map((item) => ({ id: item.id, name: item.name, quantity: item.quantity, unit: item.unit }));

  const todayKey = localDateKey(now);
  const monthKey = todayKey.slice(0, 7);
  let todayExpenses = 0;
  let monthExpenses = 0;
  for (const expense of expenses) {
    const key = localDateKey(expense.date);
    if (key === todayKey) todayExpenses += expense.amount;
    if (key.slice(0, 7) === monthKey) monthExpenses += expense.amount;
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
    lowStockCount: lowStockItems.length,
    lowStockItems: lowStockItems.slice(0, 10),
    todayExpenses,
    monthExpenses,
  });
});

export default router;
