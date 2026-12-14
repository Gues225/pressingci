import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
import { resolveShop, requireShop, shopFilter } from "../shopScope";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate, resolveShop);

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

router.get("/", async (req, res) => {
  const items = await prisma.stockItem.findMany({
    where: shopFilter(req),
    orderBy: { name: "asc" },
  });
  res.json(items);
});

router.post("/", authorize("ADMIN", "GERANT"), async (req, res) => {
  const shopId = await requireShop(req, res);
  if (!shopId) return;

  const parsed = stockItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const item = await prisma.stockItem.create({ data: { ...parsed.data, shopId } });
  res.status(201).json(item);
});

router.put("/:id", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = stockItemSchema.omit({ quantity: true }).partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await prisma.stockItem.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Article de stock introuvable" });

  const item = await prisma.stockItem.update({ where: { id: existing.id }, data: parsed.data });
  res.json(item);
});

router.get("/:id/movements", async (req, res) => {
  const item = await prisma.stockItem.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true },
  });
  if (!item) return res.status(404).json({ error: "Article de stock introuvable" });

  const movements = await prisma.stockMovement.findMany({
    where: { stockItemId: item.id },
    include: { employee: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(movements);
});

router.post("/:id/movements", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = movementSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { type, quantity, note } = parsed.data;

  const item = await prisma.stockItem.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
  });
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

  // No logActivity() here on purpose: StockMovement is already this
  // resource's detailed audit trail, and duplicating it in ActivityLog was a
  // deliberate non-goal (see CLAUDE.md).

  res.status(201).json(updatedItem);
});

export default router;
