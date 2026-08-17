import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";

const router = Router();
router.use(authenticate);

const orderItemSchema = z.object({
  articleId: z.string().min(1),
  quantity: z.number().int().positive(),
});

const orderSchema = z.object({
  clientId: z.string().min(1),
  dueDate: z.string().datetime().optional(),
  items: z.array(orderItemSchema).min(1),
});

const statusSchema = z.object({
  status: z.enum(["RECU", "EN_TRAITEMENT", "PRET", "LIVRE", "ANNULE"]),
});

async function nextReference() {
  const count = await prisma.order.count();
  const year = new Date().getFullYear();
  return `CMD-${year}-${String(count + 1).padStart(4, "0")}`;
}

router.get("/", async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const orders = await prisma.order.findMany({
    where: status ? { status: status as any } : undefined,
    include: { client: true, employee: true, items: { include: { article: true } }, payments: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(orders);
});

router.get("/:id", async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    include: { client: true, employee: true, items: { include: { article: true } }, payments: true },
  });
  if (!order) return res.status(404).json({ error: "Commande introuvable" });
  res.json(order);
});

router.post("/", async (req, res) => {
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { clientId, dueDate, items } = parsed.data;

  const articles = await prisma.article.findMany({
    where: { id: { in: items.map((i) => i.articleId) } },
  });
  if (articles.length !== new Set(items.map((i) => i.articleId)).size) {
    return res.status(400).json({ error: "Un ou plusieurs articles sont introuvables" });
  }

  const reference = await nextReference();
  const order = await prisma.order.create({
    data: {
      reference,
      clientId,
      employeeId: req.auth!.id,
      dueDate: dueDate ? new Date(dueDate) : undefined,
      items: {
        create: items.map((item) => {
          const article = articles.find((a) => a.id === item.articleId)!;
          return { articleId: item.articleId, quantity: item.quantity, unitPrice: article.price };
        }),
      },
    },
    include: { client: true, items: { include: { article: true } } },
  });

  res.status(201).json(order);
});

router.patch("/:id/status", async (req, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const order = await prisma.order.update({
    where: { id: req.params.id },
    data: { status: parsed.data.status },
  });
  res.json(order);
});

export default router;
