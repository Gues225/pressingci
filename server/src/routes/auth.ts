import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, SESSION_COOKIE } from "../middleware/auth";
import { logActivity } from "../activityLog";

const router = Router();

// Coarse per-IP throttle, in addition to the per-account lockout below: a
// single attacker IP can't hammer many different accounts either, even
// though each individual account only locks after its own 5 failures.
const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de tentatives de connexion, réessayez plus tard." },
  // The per-account lockout below is what tests exercise directly; this IP
  // throttle would otherwise trip across an entire `vitest run` (its
  // in-memory counter isn't reset by the per-test DB truncation).
  skip: () => process.env.NODE_ENV === "test",
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const SESSION_LIFETIME = "12h";
const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // SameSite=Lax already blocks the cookie on cross-site POST/PUT/DELETE
    // (only cross-site top-level GET navigations get it), which covers CSRF
    // for every state-changing route here without needing a separate CSRF
    // token. `secure` is left off in dev because the app is served over
    // plain http://localhost.
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_LIFETIME_MS,
    path: "/",
  };
}

router.post("/login", loginRateLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Email ou mot de passe invalide" });
  }
  const { email, password } = parsed.data;

  const employee = await prisma.employee.findUnique({ where: { email } });
  if (!employee || !employee.active) {
    await logActivity({
      employeeId: employee?.id,
      action: "LOGIN_FAILED",
      entityType: "Auth",
      details: `Email: ${email}`,
    });
    return res.status(401).json({ error: "Identifiants incorrects" });
  }

  if (employee.lockedUntil && employee.lockedUntil > new Date()) {
    const minutesLeft = Math.ceil((employee.lockedUntil.getTime() - Date.now()) / 60000);
    await logActivity({
      employeeId: employee.id,
      action: "LOGIN_BLOCKED",
      entityType: "Auth",
      details: "Tentative de connexion sur un compte verrouillé",
    });
    return res.status(423).json({
      error: `Compte temporairement bloqué suite à plusieurs échecs. Réessayez dans ${minutesLeft} min.`,
    });
  }

  const valid = await bcrypt.compare(password, employee.passwordHash);
  if (!valid) {
    const attempts = employee.failedLoginAttempts + 1;
    const locked = attempts >= MAX_FAILED_ATTEMPTS;
    await prisma.employee.update({
      where: { id: employee.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil: locked ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) : null,
      },
    });
    await logActivity({ employeeId: employee.id, action: "LOGIN_FAILED", entityType: "Auth" });
    if (locked) {
      await logActivity({
        employeeId: employee.id,
        action: "ACCOUNT_LOCKED",
        entityType: "Auth",
        details: `Verrouillé après ${MAX_FAILED_ATTEMPTS} échecs`,
      });
      return res.status(423).json({
        error: `Compte bloqué après ${MAX_FAILED_ATTEMPTS} échecs. Réessayez dans ${LOCKOUT_MINUTES} min.`,
      });
    }
    return res.status(401).json({ error: "Identifiants incorrects" });
  }

  await prisma.employee.update({
    where: { id: employee.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });
  await logActivity({ employeeId: employee.id, action: "LOGIN_SUCCESS", entityType: "Auth" });

  // Opportunistic cleanup: there's no scheduler in this app, so prune
  // sessions that have already outlived their token's own lifetime whenever
  // we happen to be here, instead of letting the table grow forever.
  await prisma.session.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - SESSION_LIFETIME_MS) } },
  });

  const session = await prisma.session.create({ data: { employeeId: employee.id } });
  const token = jwt.sign({ sessionId: session.id }, process.env.JWT_SECRET as string, {
    expiresIn: SESSION_LIFETIME,
  });

  res.cookie(SESSION_COOKIE, token, cookieOptions());
  res.json({
    employee: {
      id: employee.id,
      name: employee.name,
      role: employee.role,
      email: employee.email,
      active: employee.active,
    },
  });
});

router.post("/logout", authenticate, async (req, res) => {
  if (req.sessionId) {
    await prisma.session.delete({ where: { id: req.sessionId } }).catch(() => undefined);
  }
  await logActivity({ employeeId: req.auth!.id, action: "LOGOUT", entityType: "Auth" });
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.status(204).send();
});

router.get("/me", authenticate, (req, res) => {
  res.json(req.auth);
});

export default router;
