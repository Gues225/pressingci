import { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma";

// The owner (ADMIN) runs several laveries and is not attached to one:
// Employee.shopId is NULL for that role. Every other role is pinned to
// exactly one shop, so the server derives the scope from the session and
// ignores any client-supplied override — a gérant can't read another
// laverie's data by editing a header.
//
// For an ADMIN the active shop comes from the `X-Shop-Id` header (the SPA
// sets it from its shop switcher). No header means "all shops", which is
// only meaningful for read endpoints; write endpoints call requireShop()
// and refuse rather than silently writing a row with no shop.
export function resolveShop(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) return res.status(401).json({ error: "Authentification requise" });

  if (req.auth.shopId) {
    req.shopId = req.auth.shopId;
    return next();
  }

  if (req.auth.role !== "ADMIN") {
    return res.status(403).json({
      error: "Aucune laverie ne vous est assignée. Contactez le propriétaire.",
      code: "SHOP_NOT_ASSIGNED",
    });
  }

  const header = req.header("x-shop-id");
  const query = typeof req.query.shopId === "string" ? req.query.shopId : undefined;
  const requested = (header ?? query ?? "").trim();
  req.shopId = requested || null;
  next();
}

// Prisma `where` fragment. An ADMIN who hasn't picked a shop gets `{}`, i.e.
// the whole business; everyone else is filtered to their one shop.
export function shopFilter(req: Request): { shopId?: string } {
  return req.shopId ? { shopId: req.shopId } : {};
}

// For create/update/delete routes: resolves the shop to write into, or sends
// the 400 itself and returns undefined so the caller can simply `return`.
//
// An owner who runs exactly ONE shop has nothing to disambiguate, so the
// single active shop is used without requiring the header (this is also what
// keeps the pre-multi-laverie deployment working unchanged after the
// migration). With several shops, writing without a selection is genuinely
// ambiguous and is refused rather than silently filed under the wrong one.
export async function requireShop(req: Request, res: Response): Promise<string | undefined> {
  if (req.shopId) return req.shopId;

  const shops = await prisma.shop.findMany({
    where: { active: true },
    select: { id: true },
    take: 2,
  });
  if (shops.length === 1) return shops[0].id;

  res.status(400).json({
    error: "Sélectionnez une laverie avant d'effectuer cette action",
    code: "SHOP_NOT_SELECTED",
  });
  return undefined;
}
