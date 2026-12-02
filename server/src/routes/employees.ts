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
});

router.get("/", async (_req, res) => {
  const employees = await prisma.employee.findMany({
    select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(employees);
});

router.post("/", async (req, res) => {
  const parsed = employeeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { name, email, password, role } = parsed.data;
  const passwordHash = await bcrypt.hash(password, 10);
  const employee = await prisma.employee.create({
    data: { name, email, role, passwordHash },
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  await logActivity({
    employeeId: req.auth!.id,
    action: "EMPLOYEE_CREATED",
    entityType: "Employee",
    entityId: employee.id,
    details: `${employee.name} (${employee.role})`,
  });
  res.status(201).json(employee);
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
      select: { id: true, name: true, email: true, role: true, active: true },
    }),
    // Deactivating takes effect immediately, not after the token's 12h
    // lifetime — the authenticate middleware would still catch this via
    // employee.active, but dropping the session here means it's caught on
    // the very next request rather than relying on that fallback alone.
    ...(active ? [] : [prisma.session.deleteMany({ where: { employeeId: req.params.id } })]),
  ]);
  await logActivity({
    employeeId: req.auth!.id,
    action: active ? "EMPLOYEE_ACTIVATED" : "EMPLOYEE_DEACTIVATED",
    entityType: "Employee",
    entityId: employee.id,
    details: employee.name,
  });
  res.json(employee);
});

export default router;
