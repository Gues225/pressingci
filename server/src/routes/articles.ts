import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";
import { resolveShop, requireShop, shopFilter } from "../shopScope";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate, resolveShop);

export const ARTICLE_CATEGORIES = ["Lavage", "Nettoyage à sec", "Repassage"] as const;

const articleSchema = z.object({
  name: z.string().min(1),
  category: z.enum(ARTICLE_CATEGORIES).nullable().optional(),
  price: z.number().positive(),
  active: z.boolean().optional(),
});

router.get("/", async (req, res) => {
  const articles = await prisma.article.findMany({
    where: shopFilter(req),
    orderBy: { category: "asc" },
  });
  res.json(articles);
});

router.post("/", async (req, res) => {
  const shopId = await requireShop(req, res);
  if (!shopId) return;

  const parsed = articleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const article = await prisma.article.create({ data: { ...parsed.data, shopId } });
  await logActivity({
    employeeId: req.auth!.id,
    shopId,
    action: "ARTICLE_CREATED",
    entityType: "Article",
    entityId: article.id,
    details: article.name,
  });
  res.status(201).json(article);
});

router.put("/:id", async (req, res) => {
  const parsed = articleSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await prisma.article.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Article introuvable" });

  const article = await prisma.article.update({ where: { id: existing.id }, data: parsed.data });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: article.shopId,
    action: parsed.data.active === true ? "ARTICLE_REACTIVATED" : "ARTICLE_UPDATED",
    entityType: "Article",
    entityId: article.id,
    details: article.name,
  });
  res.json(article);
});

router.delete("/:id", async (req, res) => {
  const existing = await prisma.article.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ error: "Article introuvable" });

  const article = await prisma.article.update({
    where: { id: existing.id },
    data: { active: false },
  });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: article.shopId,
    action: "ARTICLE_DEACTIVATED",
    entityType: "Article",
    entityId: article.id,
    details: article.name,
  });
  res.status(204).send();
});

export default router;
