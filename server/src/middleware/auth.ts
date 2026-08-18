import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../prisma";

export type Role = "ADMIN" | "GERANT" | "CAISSIER";

export const SESSION_COOKIE = "pressing_session";

export interface AuthPayload {
  id: string;
  role: Role;
  name: string;
  email: string;
  active: boolean;
}

interface SessionTokenPayload {
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPayload;
      sessionId?: string;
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
      include: { employee: true },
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
    };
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
