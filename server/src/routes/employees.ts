import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";
import { logActivity } from "../activityLog";
import { passwordSchema as strongPasswordSchema } from "../password";

const router = Router();
router.use(authenticate, authorize("ADMIN"));

const employeeSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: strongPasswordSchema,
  role: z.enum(["ADMIN", "GERANT", "CAISSIER"]),
  // The owner (ADMIN) is deliberately cross-shop, so the field is nullable;
  // gérants and caissiers must be attached to exactly one laverie.
  shopId: z.string().min(1).nullable().optional(),
});

const employeeSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  active: true,
  createdAt: true,
  shopId: true,
  shop: { select: { id: true, name: true } },
} as const;

async function shopExists(shopId: string) {
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  return Boolean(shop);
}

router.get("/", async (_req, res) => {
  const employees = await prisma.employee.findMany({
    select: employeeSelect,
    orderBy: { createdAt: "desc" },
  });
  res.json(employees);
});

router.post("/", async (req, res) => {
  const parsed = employeeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { name, email, password, role, shopId } = parsed.data;

  if (role === "ADMIN" && shopId) {
    return res.status(400).json({
      error: "Un administrateur (propriétaire) n'est rattaché à aucune laverie en particulier",
    });
  }
  if (role !== "ADMIN") {
    if (!shopId) {
      return res.status(400).json({ error: "Sélectionnez la laverie de cet employé" });
    }
    if (!(await shopExists(shopId))) {
      return res.status(400).json({ error: "Laverie introuvable" });
    }
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const employee = await prisma.employee.create({
    data: { name, email, role, passwordHash, shopId: role === "ADMIN" ? null : shopId },
    select: employeeSelect,
  });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: employee.shopId,
    action: "EMPLOYEE_CREATED",
    entityType: "Employee",
    entityId: employee.id,
    details: `${employee.name} (${employee.role})`,
  });
  res.status(201).json(employee);
});

const assignmentSchema = z.object({
  shopId: z.string().min(1).nullable(),
});

// Moving someone between laveries is a normal owner operation (a caissier
// covers another shop for a month). The shop is re-read from the DB on every
// request, so the new scope applies on their very next call — no re-login.
router.put("/:id/shop", async (req, res) => {
  const parsed = assignmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const target = await prisma.employee.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ error: "Employé introuvable" });

  if (target.role === "ADMIN" && parsed.data.shopId) {
    return res.status(400).json({
      error: "Un administrateur (propriétaire) n'est rattaché à aucune laverie en particulier",
    });
  }
  if (target.role !== "ADMIN" && !parsed.data.shopId) {
    return res.status(400).json({ error: "Un gérant ou un caissier doit être rattaché à une laverie" });
  }
  if (parsed.data.shopId && !(await shopExists(parsed.data.shopId))) {
    return res.status(400).json({ error: "Laverie introuvable" });
  }

  const employee = await prisma.employee.update({
    where: { id: target.id },
    data: { shopId: parsed.data.shopId },
    select: employeeSelect,
  });
  await logActivity({
    employeeId: req.auth!.id,
    shopId: employee.shopId,
    action: "EMPLOYEE_SHOP_CHANGED",
    entityType: "Employee",
    entityId: employee.id,
    details: `${employee.name} → ${employee.shop?.name ?? "toutes les laveries"}`,
  });
  res.json(employee);
});

const resetPasswordSchema = z.object({ password: strongPasswordSchema });

router.put("/:id/password", async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  // A password reset means "whoever is currently logged in as this
  // employee shouldn't be assumed to still be them" — revoke every active
  // session so all devices are forced back to the login screen. The admin
  // chose this password, so force the employee to replace it with one only
  // they know before doing anything else.
  const [target] = await prisma.$transaction([
    prisma.employee.update({
      where: { id: req.params.id },
      data: {
        passwordHash,
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    }),
    prisma.session.deleteMany({ where: { employeeId: req.params.id } }),
  ]);
  await logActivity({
    employeeId: req.auth!.id,
    shopId: target.shopId,
    action: "EMPLOYEE_PASSWORD_RESET",
    entityType: "Employee",
    entityId: target.id,
    details: target.name,
  });
  res.status(204).send();
});

const activeSchema = z.object({ active: z.boolean() });

router.put("/:id/active", async (req, res) => {
  const parsed = activeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { active } = parsed.data;
  const [employee] = await prisma.$transaction([
    prisma.employee.update({
      where: { id: req.params.id },
      data: { active },
      select: employeeSelect,
    }),
    // Deactivating takes effect immediately, not after the token's 12h
    // lifetime — the authenticate middleware would still catch this via
    // employee.active, but dropping the session here means it's caught on
    // the very next request rather than relying on that fallback alone.
    ...(active ? [] : [prisma.session.deleteMany({ where: { employeeId: req.params.id } })]),
  ]);
  await logActivity({
    employeeId: req.auth!.id,
    shopId: employee.shopId,
    action: active ? "EMPLOYEE_ACTIVATED" : "EMPLOYEE_DEACTIVATED",
    entityType: "Employee",
    entityId: employee.id,
    details: employee.name,
  });
  res.json(employee);
});

export default router;
