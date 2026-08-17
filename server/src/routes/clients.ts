import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";

const router = Router();
router.use(authenticate);

const clientSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional(),
});

router.get("/", async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const clients = await prisma.client.findMany({
    where: search
      ? { OR: [{ name: { contains: search } }, { phone: { contains: search } }] }
      : undefined,
    orderBy: { createdAt: "desc" },
  });
  res.json(clients);
});

router.get("/:id", async (req, res) => {
  const client = await prisma.client.findUnique({
    where: { id: req.params.id },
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
  const parsed = clientSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const client = await prisma.client.create({ data: parsed.data });
  res.status(201).json(client);
});

router.put("/:id", async (req, res) => {
  const parsed = clientSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const client = await prisma.client.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(client);
});

router.delete("/:id", async (req, res) => {
  try {
    await prisma.client.delete({ where: { id: req.params.id } });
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
