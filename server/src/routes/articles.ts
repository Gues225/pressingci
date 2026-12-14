import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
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

const recipeSchema = z.object({
  // Bounded: a recipe with a thousand lines is a data-entry accident, not a
  // real treatment process.
  lines: z
    .array(
      z.object({
        stockItemId: z.string().min(1),
        quantity: z.number().positive().finite(),
      })
    )
    .max(50),
});

// The recipe of an article: which consumables (StockItem) its treatment
// consumes, and how much per unit of the article. Readable by everyone so the
// counter can see what a garment will use; writable by management only,
// because it drives automatic stock movements.
router.get("/:id/products", async (req, res) => {
  const article = await prisma.article.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true, name: true },
  });
  if (!article) return res.status(404).json({ error: "Article introuvable" });

  const lines = await prisma.articleProduct.findMany({
    where: { articleId: article.id },
    include: {
      stockItem: { select: { id: true, name: true, unit: true, quantity: true, active: true } },
    },
    orderBy: { stockItem: { name: "asc" } },
  });
  res.json({ article, lines });
});

router.put("/:id/products", authorize("ADMIN", "GERANT"), async (req, res) => {
  const parsed = recipeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const article = await prisma.article.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    select: { id: true, name: true, shopId: true },
  });
  if (!article) return res.status(404).json({ error: "Article introuvable" });

  const ids = [...new Set(parsed.data.lines.map((line) => line.stockItemId))];
  const shopItems = await prisma.stockItem.findMany({
    where: { id: { in: ids }, shopId: article.shopId },
    select: { id: true },
  });
  if (shopItems.length !== ids.length) {
    return res.status(400).json({ error: "Un ou plusieurs produits sont introuvables dans cette laverie" });
  }

  // Replace, don't merge: the editor sends the whole recipe, and a line the
  // owner removed must actually disappear.
  await prisma.$transaction([
    prisma.articleProduct.deleteMany({ where: { articleId: article.id } }),
    ...(parsed.data.lines.length > 0
      ? [
          prisma.articleProduct.createMany({
            data: parsed.data.lines.map((line) => ({
              shopId: article.shopId,
              articleId: article.id,
              stockItemId: line.stockItemId,
              quantity: line.quantity,
            })),
          }),
        ]
      : []),
  ]);

  await logActivity({
    employeeId: req.auth!.id,
    shopId: article.shopId,
    action: "ARTICLE_RECIPE_UPDATED",
    entityType: "Article",
    entityId: article.id,
    details: article.name,
  });

  const lines = await prisma.articleProduct.findMany({
    where: { articleId: article.id },
    include: {
      stockItem: { select: { id: true, name: true, unit: true, quantity: true, active: true } },
    },
    orderBy: { stockItem: { name: "asc" } },
  });
  res.json({ article, lines });
});

export default router;
