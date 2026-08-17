import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../src/prisma";
import type { Role } from "../src/middleware/auth";

let counter = 0;

export async function createEmployee(role: Role = "ADMIN", password = "password123") {
  counter += 1;
  const passwordHash = await bcrypt.hash(password, 10);
  const employee = await prisma.employee.create({
    data: {
      name: `Test ${role} ${counter}`,
      email: `test-${role.toLowerCase()}-${counter}@example.com`,
      passwordHash,
      role,
    },
  });
  const token = jwt.sign(
    { id: employee.id, role: employee.role, name: employee.name },
    process.env.JWT_SECRET as string,
    { expiresIn: "1h" }
  );
  return { employee, token, password };
}

export async function createClient(overrides: Partial<{ name: string; phone: string }> = {}) {
  counter += 1;
  return prisma.client.create({
    data: { name: overrides.name ?? `Client ${counter}`, phone: overrides.phone ?? `06${counter}` },
  });
}

export async function createArticle(overrides: Partial<{ name: string; category: string; price: number }> = {}) {
  counter += 1;
  return prisma.article.create({
    data: {
      name: overrides.name ?? `Article ${counter}`,
      category: overrides.category ?? "Test",
      price: overrides.price ?? 1000,
    },
  });
}

export async function createStockItem(
  overrides: Partial<{ name: string; unit: string; quantity: number; minThreshold: number }> = {}
) {
  counter += 1;
  return prisma.stockItem.create({
    data: {
      name: overrides.name ?? `Stock ${counter}`,
      unit: overrides.unit ?? "unité",
      quantity: overrides.quantity ?? 10,
      minThreshold: overrides.minThreshold ?? 2,
    },
  });
}
