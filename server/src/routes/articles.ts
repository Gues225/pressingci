import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";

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

router.post("/", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = articleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const article = await prisma.article.create({ data: parsed.data });
  res.status(201).json(article);
});

router.put("/:id", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = articleSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const article = await prisma.article.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(article);
});

router.delete("/:id", authorize("ADMIN", "GERANT"), async (req, res) => {
  await prisma.article.update({ where: { id: req.params.id }, data: { active: false } });
  res.status(204).send();
});

export default router;
