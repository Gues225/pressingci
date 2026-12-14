import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";
import { resolveShop, requireShop, shopFilter } from "../shopScope";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate, resolveShop);

const clientSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional(),
});

const SORTABLE_FIELDS = ["name", "phone", "createdAt"] as const;

// GET /clients is used two ways: dropdowns elsewhere in the app (e.g. the
// order-creation form) need the *full* client list and call this with no
// `page`, getting back a plain array exactly as before; the Clients list
// page passes `page` and gets back { items, total, page, pageSize } instead.
// This dual shape avoids paginating callers that need every client to
// populate a <select>.
router.get("/", async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const sortByParam = typeof req.query.sortBy === "string" ? req.query.sortBy : "createdAt";
  const sortBy = (SORTABLE_FIELDS as readonly string[]).includes(sortByParam)
    ? (sortByParam as (typeof SORTABLE_FIELDS)[number])
    : "createdAt";
  const sortDir = req.query.sortDir === "asc" ? "asc" : "desc";

  const where = {
    ...shopFilter(req),
    ...(search
      ? { OR: [{ name: { contains: search } }, { phone: { contains: search } }] }
      : {}),
  };
  const orderBy = { [sortBy]: sortDir };

  const page = req.query.page ? Number(req.query.page) : undefined;
  if (page && Number.isInteger(page) && page > 0) {
    const rawPageSize = Number(req.query.pageSize);
    const pageSize = Number.isFinite(rawPageSize) && rawPageSize > 0 ? Math.min(rawPageSize, 100) : 20;
    const [items, total] = await Promise.all([
      prisma.client.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.client.count({ where }),
    ]);
    return res.json({ items, total, page, pageSize });
  }

  const clients = await prisma.client.findMany({ where, orderBy });
  res.json(clients);
});

router.get("/:id", async (req, res) => {
  // findFirst + scope, not findUnique: a caissier of shop A must not be able
  // to read shop B's client by guessing its id.
  const client = await prisma.client.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    include: {
      orders: {
        orderBy: { createdAt: "desc" },
        include: { items: { include: { article: true } }, payments: true },
      },
    },
  });
  if (!client) return res.status(404).json({ error: "Client introuvable" });
  res.json(client);
});

router.post("/", async (req, res) => {
  const shopId = await requireShop(req, res);
  if (!shopId) return;

  const parsed = clientSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try {
    const client = await prisma.client.create({ data: { ...parsed.data, shopId } });
    await logActivity({
      employeeId: req.auth!.id,
      shopId,
      action: "CLIENT_CREATED",
      entityType: "Client",
      entityId: client.id,
      details: client.name,
    });
    res.status(201).json(client);
  } catch (err) {
    // Phone numbers are unique per laverie, not globally: the same person can
    // be a customer of two shops belonging to the same owner.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return res
        .status(409)
        .json({ error: "Ce numéro de téléphone est déjà utilisé dans cette laverie" });
    }
    throw err;
  }
});

router.put("/:id", async (req, res) => {
  const parsed = clientSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await prisma.client.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Client introuvable" });

  try {
    const client = await prisma.client.update({ where: { id: existing.id }, data: parsed.data });
    await logActivity({
      employeeId: req.auth!.id,
      shopId: client.shopId,
      action: "CLIENT_UPDATED",
      entityType: "Client",
      entityId: client.id,
      details: client.name,
    });
    res.json(client);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return res
        .status(409)
        .json({ error: "Ce numéro de téléphone est déjà utilisé dans cette laverie" });
    }
    throw err;
  }
});

router.delete("/:id", async (req, res) => {
  const existing = await prisma.client.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Client introuvable" });

  try {
    const client = await prisma.client.delete({ where: { id: existing.id } });
    await logActivity({
      employeeId: req.auth!.id,
      shopId: client.shopId,
      action: "CLIENT_DELETED",
      entityType: "Client",
      entityId: client.id,
      details: client.name,
    });
    res.status(204).send();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      return res
        .status(409)
        .json({ error: "Ce client a des commandes associées et ne peut pas être supprimé" });
    }
    throw err;
  }
});

export default router;
