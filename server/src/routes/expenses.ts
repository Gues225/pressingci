import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
import { resolveShop, requireShop, shopFilter } from "../shopScope";
import { toCsv } from "../csv";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate, resolveShop);

export const EXPENSE_CATEGORIES = [
  "Fournitures",
  "Salaires",
  "Loyer",
  "Électricité",
  "Eau",
  "Transport",
  "Maintenance",
  "Autre",
] as const;

const expenseSchema = z.object({
  label: z.string().min(1),
  category: z.enum(EXPENSE_CATEGORIES).nullable().optional(),
  amount: z.number().positive(),
  date: z.string().datetime().optional(),
  note: z.string().optional(),
});

router.get("/", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const from = typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;

  const expenses = await prisma.expense.findMany({
    where: {
      ...shopFilter(req),
      category: category || undefined,
      date: {
        gte: from ? new Date(from) : undefined,
        lte: to ? new Date(to) : undefined,
      },
    },
    include: { employee: true },
    orderBy: { date: "desc" },
  });
  res.json(expenses);
});

router.get("/export", authorize("ADMIN", "GERANT"), async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const from = typeof req.query.from === "string" ? new Date(req.query.from) : undefined;
  const to = typeof req.query.to === "string" ? new Date(req.query.to) : undefined;

  const expenses = await prisma.expense.findMany({
    where: { ...shopFilter(req), category: category || undefined, date: { gte: from, lte: to } },
    include: { employee: true },
    orderBy: { date: "asc" },
  });

  const rows = expenses.map((e) => [
    e.date.toLocaleDateString("fr-FR"),
    e.label,
    e.category ?? "",
    e.amount,
    e.employee.name,
    e.note ?? "",
  ]);

  const csv = toCsv(["Date", "Libellé", "Catégorie", "Montant", "Employé", "Note"], rows);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depenses.csv"');
  res.send(csv);
});

router.post("/", authorize("ADMIN", "GERANT"), async (req, res) => {
  const shopId = await requireShop(req, res);
  if (!shopId) return;

  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { label, category, amount, date, note } = parsed.data;
  const expense = await prisma.expense.create({
    data: {
      shopId,
      label,
      category,
      amount,
      note,
      date: date ? new Date(date) : undefined,
      employeeId: req.auth!.id,
    },
    include: { employee: true },
  });
  await logActivity({
    employeeId: req.auth!.id,
    shopId,
    action: "EXPENSE_CREATED",
    entityType: "Expense",
    entityId: expense.id,
    details: `${expense.label}: ${expense.amount} F`,
  });
  res.status(201).json(expense);
});

router.put("/:id", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = expenseSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await prisma.expense.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Dépense introuvable" });

  const { date, ...rest } = parsed.data;
  const expense = await prisma.expense.update({
    where: { id: existing.id },
    data: { ...rest, date: date ? new Date(date) : undefined },
    include: { employee: true },
  });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: expense.shopId,
    action: "EXPENSE_UPDATED",
    entityType: "Expense",
    entityId: expense.id,
    details: `${expense.label}: ${expense.amount} F`,
  });
  res.json(expense);
});

router.delete("/:id", authorize("ADMIN", "GERANT"), async (req, res) => {
  const existing = await prisma.expense.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Dépense introuvable" });

  const expense = await prisma.expense.delete({ where: { id: existing.id } });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: expense.shopId,
    action: "EXPENSE_DELETED",
    entityType: "Expense",
    entityId: expense.id,
    details: `${expense.label}: ${expense.amount} F`,
  });
  res.status(204).send();
});

export default router;
