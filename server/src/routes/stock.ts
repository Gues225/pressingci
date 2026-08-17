import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";

const router = Router();
router.use(authenticate);

const stockItemSchema = z.object({
  name: z.string().min(1),
  unit: z.string().min(1),
  quantity: z.number().min(0).optional(),
  minThreshold: z.number().min(0).optional(),
  active: z.boolean().optional(),
});

const movementSchema = z.object({
  type: z.enum(["ENTREE", "SORTIE"]),
  quantity: z.number().positive(),
  note: z.string().optional(),
});

router.get("/", async (_req, res) => {
  const items = await prisma.stockItem.findMany({ orderBy: { name: "asc" } });
  res.json(items);
});

router.post("/", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = stockItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const item = await prisma.stockItem.create({ data: parsed.data });
  res.status(201).json(item);
});

router.put("/:id", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = stockItemSchema.omit({ quantity: true }).partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const item = await prisma.stockItem.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(item);
});

router.get("/:id/movements", async (req, res) => {
  const movements = await prisma.stockMovement.findMany({
    where: { stockItemId: req.params.id },
    include: { employee: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(movements);
});

router.post("/:id/movements", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = movementSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { type, quantity, note } = parsed.data;

  const item = await prisma.stockItem.findUnique({ where: { id: req.params.id } });
  if (!item) return res.status(404).json({ error: "Article de stock introuvable" });

  if (type === "SORTIE" && quantity > item.quantity) {
    return res.status(400).json({ error: "Stock insuffisant pour cette sortie" });
  }

  const delta = type === "ENTREE" ? quantity : -quantity;
  const [, updatedItem] = await prisma.$transaction([
    prisma.stockMovement.create({
      data: { stockItemId: item.id, type, quantity, note, employeeId: req.auth!.id },
    }),
    prisma.stockItem.update({
      where: { id: item.id },
      data: { quantity: { increment: delta } },
    }),
  ]);

  res.status(201).json(updatedItem);
});

export default router;
