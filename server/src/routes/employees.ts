import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";

const router = Router();
router.use(authenticate, authorize("ADMIN"));

const employeeSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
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
  res.status(201).json(employee);
});

const passwordSchema = z.object({ password: z.string().min(6) });

router.put("/:id/password", async (req, res) => {
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  await prisma.employee.update({ where: { id: req.params.id }, data: { passwordHash } });
  res.status(204).send();
});

router.put("/:id/active", async (req, res) => {
  const active = Boolean(req.body?.active);
  const employee = await prisma.employee.update({
    where: { id: req.params.id },
    data: { active },
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  res.json(employee);
});

export default router;
