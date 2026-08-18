import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate);

export const ARTICLE_CATEGORIES = ["Lavage", "Nettoyage à sec", "Repassage"] as const;

const articleSchema = z.object({
  name: z.string().min(1),
  category: z.enum(ARTICLE_CATEGORIES).nullable().optional(),
  price: z.number().positive(),
  active: z.boolean().optional(),
});

router.get("/", async (req, res) => {
  const articles = await prisma.article.findMany({ orderBy: { category: "asc" } });
  res.json(articles);
});

router.post("/", async (req, res) => {
  const parsed = articleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const article = await prisma.article.create({ data: parsed.data });
  await logActivity({
    employeeId: req.auth!.id,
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
  const article = await prisma.article.update({ where: { id: req.params.id }, data: parsed.data });
  await logActivity({
    employeeId: req.auth!.id,
    action: parsed.data.active === true ? "ARTICLE_REACTIVATED" : "ARTICLE_UPDATED",
    entityType: "Article",
    entityId: article.id,
    details: article.name,
  });
  res.json(article);
});

router.delete("/:id", async (req, res) => {
  const article = await prisma.article.update({
    where: { id: req.params.id },
    data: { active: false },
  });
  await logActivity({
    employeeId: req.auth!.id,
    action: "ARTICLE_DEACTIVATED",
    entityType: "Article",
    entityId: article.id,
    details: article.name,
  });
  res.status(204).send();
});

export default router;
