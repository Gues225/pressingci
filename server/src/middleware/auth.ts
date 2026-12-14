import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../prisma";

export type Role = "ADMIN" | "GERANT" | "CAISSIER";

// __Host- forces Secure + Path=/ + no Domain, which locks the cookie to this
// exact origin and blocks a subdomain from overwriting it. It cannot be used
// over plain http://localhost in dev, hence the environment split.
export const SESSION_COOKIE =
  process.env.NODE_ENV === "production" ? "__Host-pressing_session" : "pressing_session";

// Routes an employee with a pending mandatory password change is still
// allowed to hit: they need to read who they are, log out, or change it.
const PASSWORD_CHANGE_ALLOWED_PATHS = new Set([
  "/api/auth/me",
  "/api/auth/logout",
  "/api/auth/change-password",
]);

export interface AuthPayload {
  id: string;
  role: Role;
  name: string;
  email: string;
  active: boolean;
  mustChangePassword: boolean;
  /** Shop the employee is assigned to. NULL for the owner (ADMIN). */
  shopId: string | null;
  shopName: string | null;
}

interface SessionTokenPayload {
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPayload;
      sessionId?: string;
      /** Shop the request is scoped to; set by resolveShop() in shopScope.ts. */
      shopId?: string | null;
    }
  }
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length);
  const cookieToken = req.cookies?.[SESSION_COOKIE];
  return typeof cookieToken === "string" ? cookieToken : null;
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: "Authentification requise" });
  }

  let payload: SessionTokenPayload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET as string) as SessionTokenPayload;
  } catch {
    return res.status(401).json({ error: "Session invalide ou expirée, veuillez vous reconnecter" });
  }

  // The JWT only proves the token was issued by us and hasn't expired; it does
  // NOT prove the session is still active or that the employee is still valid.
  // Both are re-checked against the database on every request — revoking a
  // session (logout, deactivation, password reset) means deleting this row,
  // which invalidates the token immediately instead of waiting out its 12h
  // lifetime. Role/name always come from this fresh lookup, never from the
  // token payload, so a stale/forged claim in the JWT can't grant access.
  try {
    const session = await prisma.session.findUnique({
      where: { id: payload.sessionId },
      include: { employee: { include: { shop: true } } },
    });
    if (!session || !session.employee.active) {
      return res.status(401).json({ error: "Session invalide ou expirée, veuillez vous reconnecter" });
    }

    req.sessionId = session.id;
    req.auth = {
      id: session.employee.id,
      role: session.employee.role as Role,
      name: session.employee.name,
      email: session.employee.email,
      active: session.employee.active,
      mustChangePassword: session.employee.mustChangePassword,
      shopId: session.employee.shopId,
      shopName: session.employee.shop?.name ?? null,
    };

    // A seeded/admin-reset account must not be usable until its password is
    // changed — otherwise a publicly documented default credential is a
    // full admin session. Everything except the three recovery routes is
    // blocked until the flag clears.
    const pathname = req.originalUrl.split("?")[0];
    if (req.auth.mustChangePassword && !PASSWORD_CHANGE_ALLOWED_PATHS.has(pathname)) {
      return res.status(403).json({
        error: "Vous devez changer votre mot de passe avant de continuer.",
        code: "PASSWORD_CHANGE_REQUIRED",
      });
    }

    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return res.status(403).json({ error: "Accès refusé" });
    }
    next();
  };
}
