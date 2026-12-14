import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import PDFDocument from "pdfkit";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
import { resolveShop, requireShop, shopFilter } from "../shopScope";
import { toCsv } from "../csv";
import { logActivity } from "../activityLog";

const router = Router();
router.use(authenticate, resolveShop);

const orderItemSchema = z.object({
  articleId: z.string().min(1),
  quantity: z.number().int().positive(),
});

const orderSchema = z.object({
  clientId: z.string().min(1),
  dueDate: z.string().datetime().optional(),
  // Bounded: express.json already caps the body at 100kb, but a huge array
  // would still create thousands of rows and a giant PDF in one request.
  items: z.array(orderItemSchema).min(1).max(200),
});

const editOrderSchema = z.object({
  dueDate: z.string().datetime().nullable().optional(),
  items: z.array(orderItemSchema).min(1).max(200),
});

const LOCKED_STATUSES = new Set(["LIVRE", "ANNULE"]);

// Explicit state machine. Without it, PATCH could reopen a LIVRE/ANNULE order
// and then PUT could rewrite its lines — silently bypassing the lock above.
// Forward jumps are allowed (a small shop often skips straight from RECU to
// LIVRE); what is forbidden is moving backwards and, above all, leaving
// LIVRE/ANNULE, which are final.
const STATUS_TRANSITIONS: Record<string, readonly string[]> = {
  RECU: ["EN_TRAITEMENT", "PRET", "LIVRE", "ANNULE"],
  EN_TRAITEMENT: ["PRET", "LIVRE", "ANNULE"],
  PRET: ["LIVRE", "EN_TRAITEMENT", "ANNULE"],
  LIVRE: [],
  ANNULE: [],
};

const statusSchema = z.object({
  status: z.enum(["RECU", "EN_TRAITEMENT", "PRET", "LIVRE", "ANNULE"]),
});

function formatAmount(n: number) {
  // pdfkit's built-in Helvetica font can't render the narrow no-break space
  // that Number.toLocaleString("fr-FR") uses as a thousands separator.
  return `${n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} F`;
}

// Sequence is per shop: each laverie has its own CMD-2026-0001. Counting
// within the shop is what makes the reference meaningful on a paper ticket.
async function nextReference(shopId: string) {
  const count = await prisma.order.count({ where: { shopId } });
  const year = new Date().getFullYear();
  return `CMD-${year}-${String(count + 1).padStart(4, "0")}`;
}

function isReferenceCollision(err: unknown) {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === "P2002" &&
    String((err.meta as { target?: unknown } | undefined)?.target ?? "").includes("reference")
  );
}

const ORDER_SORTABLE_FIELDS = ["createdAt", "reference", "status", "dueDate"] as const;

// Same dual-shape convention as GET /clients: no `page` -> plain array
// (nothing currently relies on this, but keeping the contract consistent
// avoids surprises for future callers), `page` present -> paginated object.
router.get("/", async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;
  const sortByParam = typeof req.query.sortBy === "string" ? req.query.sortBy : "createdAt";
  const sortBy = (ORDER_SORTABLE_FIELDS as readonly string[]).includes(sortByParam)
    ? (sortByParam as (typeof ORDER_SORTABLE_FIELDS)[number])
    : "createdAt";
  const sortDir = req.query.sortDir === "asc" ? "asc" : "desc";

  const where = {
    ...shopFilter(req),
    status: status || undefined,
    ...(search
      ? {
          OR: [
            { reference: { contains: search } },
            { client: { name: { contains: search } } },
            { client: { phone: { contains: search } } },
          ],
        }
      : {}),
  };
  const orderBy = { [sortBy]: sortDir };
  const include = {
    client: true,
    shop: true,
    employee: true,
    items: { include: { article: true } },
    payments: true,
  } as const;

  const page = Number(req.query.page);
  if (Number.isInteger(page) && page > 0) {
    const rawPageSize = Number(req.query.pageSize);
    const pageSize = Number.isFinite(rawPageSize) && rawPageSize > 0 ? Math.min(rawPageSize, 100) : 20;
    const [items, total] = await Promise.all([
      prisma.order.findMany({ where, include, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.order.count({ where }),
    ]);
    return res.json({ items, total, page, pageSize });
  }

  const orders = await prisma.order.findMany({ where, include, orderBy });
  res.json(orders);
});

// Registered before /:id so "export" isn't swallowed as an order id by
// that route — Express matches routes in registration order, and /:id
// would otherwise match GET /orders/export just as happily.
router.get("/export", authorize("ADMIN", "GERANT"), async (req, res) => {
  const from = typeof req.query.from === "string" ? new Date(req.query.from) : undefined;
  const to = typeof req.query.to === "string" ? new Date(req.query.to) : undefined;

  const orders = await prisma.order.findMany({
    where: { ...shopFilter(req), createdAt: { gte: from, lte: to } },
    include: { client: true, items: true, payments: true },
    orderBy: { createdAt: "asc" },
  });

  const rows = orders.map((order) => {
    const total = order.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const paid = order.payments.reduce((sum, p) => sum + p.amount, 0);
    return [
      order.reference,
      order.createdAt.toLocaleDateString("fr-FR"),
      order.client.name,
      order.client.phone,
      order.status,
      total,
      paid,
      total - paid,
    ];
  });

  const csv = toCsv(
    ["Référence", "Date", "Client", "Téléphone", "Statut", "Total", "Payé", "Reste dû"],
    rows
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="commandes.csv"');
  res.send(csv);
});

router.get("/:id", async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    include: {
      client: true,
      shop: true,
      employee: true,
      items: { include: { article: true } },
      payments: true,
    },
  });
  if (!order) return res.status(404).json({ error: "Commande introuvable" });
  res.json(order);
});

router.post("/", async (req, res) => {
  const shopId = await requireShop(req, res);
  if (!shopId) return;

  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { clientId, dueDate, items } = parsed.data;

  // A commande may only mix a client and articles that belong to the shop it
  // is being created in — otherwise a caissier could price one shop's order
  // with another shop's catalog by passing foreign ids.
  const client = await prisma.client.findFirst({ where: { id: clientId, shopId } });
  if (!client) return res.status(400).json({ error: "Client introuvable dans cette laverie" });

  const articles = await prisma.article.findMany({
    where: { id: { in: items.map((i) => i.articleId) }, shopId },
  });
  if (articles.length !== new Set(items.map((i) => i.articleId)).size) {
    return res.status(400).json({ error: "Un ou plusieurs articles sont introuvables" });
  }

  // count()+1 is not atomic: two concurrent creations can compute the same
  // reference and one hits the unique constraint. Retry with a fresh count
  // rather than surfacing a 500 to the cashier.
  let order;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const reference = await nextReference(shopId);
    try {
      order = await prisma.order.create({
        data: {
          shopId,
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
        include: { client: true, shop: true, items: { include: { article: true } } },
      });
      break;
    } catch (err) {
      if (!isReferenceCollision(err) || attempt === 4) throw err;
    }
  }
  if (!order) return res.status(409).json({ error: "Impossible de générer une référence unique" });
  await logActivity({
    employeeId: req.auth!.id,
    shopId,
    action: "ORDER_CREATED",
    entityType: "Order",
    entityId: order.id,
    details: order.reference,
  });

  res.status(201).json(order);
});

router.put("/:id", async (req, res) => {
  const existing = await prisma.order.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
  });
  if (!existing) return res.status(404).json({ error: "Commande introuvable" });
  if (LOCKED_STATUSES.has(existing.status)) {
    return res
      .status(409)
      .json({ error: "Une commande livrée ou annulée ne peut plus être modifiée" });
  }

  const parsed = editOrderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { dueDate, items } = parsed.data;

  const articles = await prisma.article.findMany({
    where: { id: { in: items.map((i) => i.articleId) }, shopId: existing.shopId },
  });
  if (articles.length !== new Set(items.map((i) => i.articleId)).size) {
    return res.status(400).json({ error: "Un ou plusieurs articles sont introuvables" });
  }

  const order = await prisma.order.update({
    where: { id: existing.id },
    data: {
      dueDate: dueDate === undefined ? undefined : dueDate ? new Date(dueDate) : null,
      items: {
        deleteMany: {},
        create: items.map((item) => {
          const article = articles.find((a) => a.id === item.articleId)!;
          return { articleId: item.articleId, quantity: item.quantity, unitPrice: article.price };
        }),
      },
    },
    include: {
      client: true,
      shop: true,
      employee: true,
      items: { include: { article: true } },
      payments: true,
    },
  });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: order.shopId,
    action: "ORDER_UPDATED",
    entityType: "Order",
    entityId: order.id,
    details: order.reference,
  });

  res.json(order);
});

router.get("/:id/invoice", async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    include: { client: true, shop: true, items: { include: { article: true } }, payments: true },
  });
  if (!order) return res.status(404).json({ error: "Commande introuvable" });

  const total = order.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const paid = order.payments.reduce((sum, p) => sum + p.amount, 0);

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${order.reference}.pdf"`);

  const doc = new PDFDocument({ margin: 50 });
  doc.pipe(res);

  doc.fontSize(20).text("Pressing — Facture", { align: "left" });
  doc.moveDown(0.5);
  doc.fontSize(10).fillColor("#555").text(`Laverie: ${order.shop.name}`);
  if (order.shop.address) doc.text(order.shop.address);
  if (order.shop.phone) doc.text(`Tél: ${order.shop.phone}`);
  doc.text(`Référence: ${order.reference}`);
  doc.text(`Date: ${order.createdAt.toLocaleDateString("fr-FR")}`);
  if (order.dueDate) doc.text(`Échéance: ${order.dueDate.toLocaleDateString("fr-FR")}`);
  doc.moveDown();

  doc.fillColor("#000").fontSize(12).text("Client", { underline: true });
  doc.fontSize(10).text(order.client.name);
  doc.text(order.client.phone);
  if (order.client.address) doc.text(order.client.address);
  doc.moveDown();

  const tableTop = doc.y;
  doc.fontSize(10).fillColor("#000");
  doc.text("Article", 50, tableTop, { width: 220 });
  doc.text("Qté", 270, tableTop, { width: 60, align: "right" });
  doc.text("Prix unit.", 340, tableTop, { width: 80, align: "right" });
  doc.text("Sous-total", 430, tableTop, { width: 80, align: "right" });
  doc.moveTo(50, tableTop + 15).lineTo(510, tableTop + 15).stroke();

  let y = tableTop + 22;
  for (const item of order.items) {
    doc.text(item.article.name, 50, y, { width: 220 });
    doc.text(String(item.quantity), 270, y, { width: 60, align: "right" });
    doc.text(formatAmount(item.unitPrice), 340, y, { width: 80, align: "right" });
    doc.text(formatAmount(item.unitPrice * item.quantity), 430, y, {
      width: 80,
      align: "right",
    });
    y += 20;
  }

  doc.moveTo(50, y + 4).lineTo(510, y + 4).stroke();
  y += 14;
  doc.fontSize(11).text(`Total: ${formatAmount(total)}`, 340, y, { width: 170, align: "right" });
  y += 16;
  doc.text(`Payé: ${formatAmount(paid)}`, 340, y, { width: 170, align: "right" });
  y += 16;
  doc.fontSize(12).text(`Reste à payer: ${formatAmount(total - paid)}`, 340, y, {
    width: 170,
    align: "right",
  });

  doc.end();
});

// Narrow receipt-style PDF (~80mm thermal-printer width) handed to the
// client at drop-off — what they show to reclaim their laundry. Deliberately
// omits prices/payment details, unlike /invoice: it's a claim ticket, not a
// financial document. Page height is computed up front from the item count
// since pdfkit needs a fixed page size at creation time.
const TICKET_WIDTH = 227; // ~80mm at 72dpi, the common thermal receipt width
const TICKET_MARGIN = 14;

router.get("/:id/ticket", async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    include: { client: true, shop: true, items: { include: { article: true } } },
  });
  if (!order) return res.status(404).json({ error: "Commande introuvable" });

  const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const height = 250 + order.items.length * 16;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${order.reference}-ticket.pdf"`);

  const doc = new PDFDocument({ size: [TICKET_WIDTH, height], margin: TICKET_MARGIN });
  doc.pipe(res);

  const contentWidth = TICKET_WIDTH - TICKET_MARGIN * 2;

  // The sim is printed on the ticket so a client's laundry isn't lost in the
  // wrong branch when the same owner runs several laveries.
  doc.fontSize(13).text(order.shop.name.toUpperCase(), { align: "center" });
  doc.fontSize(8).fillColor("#555").text("Ticket de dépôt", { align: "center" });
  doc.moveDown(0.5);
  doc.moveTo(TICKET_MARGIN, doc.y).lineTo(TICKET_WIDTH - TICKET_MARGIN, doc.y).stroke();
  doc.moveDown(0.5);

  doc.fillColor("#000").fontSize(16).text(order.reference, { align: "center" });
  doc.moveDown(0.5);
  doc.moveTo(TICKET_MARGIN, doc.y).lineTo(TICKET_WIDTH - TICKET_MARGIN, doc.y).stroke();
  doc.moveDown(0.5);

  doc.fontSize(9);
  doc.text(`Client: ${order.client.name}`);
  doc.text(`Tél: ${order.client.phone}`);
  doc.text(`Déposé le: ${order.createdAt.toLocaleDateString("fr-FR")}`);
  doc.text(`Prêt le: ${order.dueDate ? order.dueDate.toLocaleDateString("fr-FR") : "à confirmer"}`);
  doc.moveDown(0.5);
  doc.moveTo(TICKET_MARGIN, doc.y).lineTo(TICKET_WIDTH - TICKET_MARGIN, doc.y).stroke();
  doc.moveDown(0.5);

  for (const item of order.items) {
    doc.text(`${item.quantity} x ${item.article.name}`, { width: contentWidth });
  }
  doc.moveDown(0.5);
  doc.moveTo(TICKET_MARGIN, doc.y).lineTo(TICKET_WIDTH - TICKET_MARGIN, doc.y).stroke();
  doc.moveDown(0.5);

  doc.fontSize(9).text(`Total articles: ${totalItems}`, { align: "right" });
  doc.moveDown(1);
  doc
    .fontSize(8)
    .fillColor("#555")
    .text("Merci de présenter ce ticket lors du retrait.", { align: "center" });

  doc.end();
});

router.patch("/:id/status", async (req, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const existing = await prisma.order.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
  });
  if (!existing) return res.status(404).json({ error: "Commande introuvable" });

  const next = parsed.data.status;
  if (next === existing.status) return res.json(existing);

  const allowed = STATUS_TRANSITIONS[existing.status] ?? [];
  if (!allowed.includes(next)) {
    await logActivity({
      employeeId: req.auth!.id,
      shopId: existing.shopId,
      action: "ORDER_STATUS_REFUSED",
      entityType: "Order",
      entityId: existing.id,
      details: `${existing.reference}: ${existing.status} → ${next}`,
    });
    return res.status(409).json({
      error: `Transition de statut refusée (${existing.status} → ${next})`,
    });
  }

  const order = await prisma.order.update({
    where: { id: existing.id },
    data: { status: next },
  });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: order.shopId,
    action: "ORDER_STATUS_CHANGED",
    entityType: "Order",
    entityId: order.id,
    details: `${order.reference}: ${existing.status} → ${order.status}`,
  });
  res.json(order);
});

class ConsumeError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

// Deducts the treatment products for every article of the order from the
// shop's stock, using the recipes defined in the Articles screen. Stock only
// ever changes through StockMovement — this creates one SORTIE per product,
// notes the order reference, and stamps Order.stockConsumedAt so a second
// click cannot double-deduct. Refuses (409) if there is nothing to consume,
// and (400) if a product would go negative rather than silently letting the
// balance drift below zero.
router.post("/:id/consume", authorize("ADMIN", "GERANT"), async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, ...shopFilter(req) },
    include: {
      items: {
        include: {
          article: {
            include: {
              products: { include: { stockItem: true } },
            },
          },
        },
      },
    },
  });
  if (!order) return res.status(404).json({ error: "Commande introuvable" });
  if (order.status === "ANNULE") {
    return res.status(409).json({ error: "Impossible de consommer les produits d'une commande annulée" });
  }
  if (order.stockConsumedAt) {
    return res
      .status(409)
      .json({ error: "Les produits de cette commande ont déjà été déduits du stock" });
  }

  // Several garments of the same order can share a product (two chemises use
  // the same detergent): aggregate first so the stock check sees the total.
  const needed = new Map<string, { name: string; unit: string; quantity: number }>();
  for (const item of order.items) {
    for (const line of item.article.products) {
      const current = needed.get(line.stockItemId);
      const quantity = line.quantity * item.quantity;
      if (current) current.quantity += quantity;
      else {
        needed.set(line.stockItemId, {
          name: line.stockItem.name,
          unit: line.stockItem.unit,
          quantity,
        });
      }
    }
  }
  if (needed.size === 0) {
    return res.status(409).json({
      error: "Aucune recette produit n'est définie pour les articles de cette commande",
    });
  }

  let movements;
  try {
    movements = await prisma.$transaction(async (tx) => {
      const created = [];
      for (const [stockItemId, info] of needed) {
        // Re-read inside the transaction so the check and the decrement are
        // one atomic step per product.
        const stockItem = await tx.stockItem.findFirst({
          where: { id: stockItemId, shopId: order.shopId },
        });
        if (!stockItem) throw new ConsumeError(400, `Produit introuvable : ${info.name}`);
        const quantity = Number(info.quantity.toFixed(3));
        if (stockItem.quantity + 1e-9 < quantity) {
          throw new ConsumeError(
            400,
            `Stock insuffisant pour ${stockItem.name} : ${stockItem.quantity} ${stockItem.unit} en stock, ${quantity} ${stockItem.unit} requis`
          );
        }
        await tx.stockItem.update({
          where: { id: stockItem.id },
          data: { quantity: { decrement: quantity } },
        });
        created.push(
          await tx.stockMovement.create({
            data: {
              stockItemId: stockItem.id,
              type: "SORTIE",
              quantity,
              note: `Commande ${order.reference}`,
              employeeId: req.auth!.id,
            },
            include: { stockItem: { select: { id: true, name: true, unit: true } } },
          })
        );
      }
      await tx.order.update({
        where: { id: order.id },
        data: { stockConsumedAt: new Date() },
      });
      return created;
    });
  } catch (err) {
    if (err instanceof ConsumeError) return res.status(err.status).json({ error: err.message });
    throw err;
  }

  await logActivity({
    employeeId: req.auth!.id,
    shopId: order.shopId,
    action: "ORDER_PRODUCTS_CONSUMED",
    entityType: "Order",
    entityId: order.id,
    details: `${order.reference}: ${movements.map((m) => `${m.stockItem.name} ×${m.quantity}`).join(", ")}`,
  });

  res.json({ orderId: order.id, stockConsumedAt: new Date(), movements });
});

export default router;
