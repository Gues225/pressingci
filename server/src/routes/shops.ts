import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
import { logActivity } from "../activityLog";

const router = Router();
// Only the owner runs several laveries. A gérant is attached to one shop and
// has no business listing or creating the others.
router.use(authenticate, authorize("ADMIN"));

const shopSchema = z.object({
  name: z.string().min(1).max(120),
  address: z.string().max(240).optional().or(z.literal("")),
  phone: z.string().max(40).optional().or(z.literal("")),
  active: z.boolean().optional(),
});

const shopSelect = {
  id: true,
  name: true,
  address: true,
  phone: true,
  active: true,
  createdAt: true,
  _count: { select: { employees: true, orders: true, clients: true } },
} as const;

router.get("/", async (_req, res) => {
  const shops = await prisma.shop.findMany({
    select: shopSelect,
    orderBy: { createdAt: "asc" },
  });
  res.json(shops);
});

router.post("/", async (req, res) => {
  const parsed = shopSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { name, address, phone } = parsed.data;
  const shop = await prisma.shop.create({
    data: { name, address: address || null, phone: phone || null },
    select: { id: true, name: true, address: true, phone: true, active: true, createdAt: true },
  });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: shop.id,
    action: "SHOP_CREATED",
    entityType: "Shop",
    entityId: shop.id,
    details: shop.name,
  });
  res.status(201).json(shop);
});

router.put("/:id", async (req, res) => {
  const parsed = shopSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { name, address, phone, active } = parsed.data;

  if (active === false) {
    // Deactivating the only active shop would leave the owner with nothing to
    // select, and every employee of that shop locked out of their workspace.
    const activeCount = await prisma.shop.count({ where: { active: true } });
    const target = await prisma.shop.findUnique({ where: { id: req.params.id } });
    if (!target) return res.status(404).json({ error: "Laverie introuvable" });
    if (target.active && activeCount <= 1) {
      return res
        .status(409)
        .json({ error: "Impossible de désactiver la dernière laverie active" });
    }
  }

  try {
    const shop = await prisma.shop.update({
      where: { id: req.params.id },
      data: {
        name,
        address: address === undefined ? undefined : address || null,
        phone: phone === undefined ? undefined : phone || null,
        active,
      },
      select: { id: true, name: true, address: true, phone: true, active: true, createdAt: true },
    });
    await logActivity({
      employeeId: req.auth!.id,
      shopId: shop.id,
      action: active === true ? "SHOP_REACTIVATED" : "SHOP_UPDATED",
      entityType: "Shop",
      entityId: shop.id,
      details: shop.name,
    });
    res.json(shop);
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === "P2025") {
      return res.status(404).json({ error: "Laverie introuvable" });
    }
    throw err;
  }
});

export default router;
