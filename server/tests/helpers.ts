import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../src/prisma";
import type { Role } from "../src/middleware/auth";

let counter = 0;

// Every business row is scoped to a laverie now. Tests don't care which one,
// so they all share a single well-known shop created on demand. Using a
// fixed id (and upsert) keeps it stable across the per-test truncation.
export const TEST_SHOP_ID = "test-shop";

export async function getTestShop() {
  return prisma.shop.upsert({
    where: { id: TEST_SHOP_ID },
    update: {},
    create: { id: TEST_SHOP_ID, name: "Laverie de test" },
  });
}

export async function createEmployee(role: Role = "ADMIN", password = "password123") {
  counter += 1;
  const passwordHash = await bcrypt.hash(password, 10);
  // ADMIN is the owner: not attached to a shop. Every other role must be,
  // otherwise resolveShop() refuses the request with SHOP_NOT_ASSIGNED.
  // The shop is created in both cases: tests truncate it between runs, and
  // an owner with no shop at all has nothing to write into (requireShop()).
  const shop = await getTestShop();
  return createEmployeeInShop(role === "ADMIN" ? null : shop.id, role, password, passwordHash);
}

// Separate laverie for the multi-shop isolation tests: a gérant of shop A
// must be provably unable to reach shop B's rows.
export async function createShop(name = "Seconde laverie") {
  counter += 1;
  return prisma.shop.create({ data: { name: `${name} ${counter}` } });
}

export async function createEmployeeInShop(
  shopId: string | null,
  role: Role = "CAISSIER",
  password = "password123",
  precomputedHash?: string
) {
  counter += 1;
  const passwordHash = precomputedHash ?? (await bcrypt.hash(password, 10));
  const employee = await prisma.employee.create({
    data: {
      name: `Test ${role} ${counter}`,
      email: `test-${role.toLowerCase()}-${counter}@example.com`,
      passwordHash,
      role,
      shopId,
    },
  });
  const session = await prisma.session.create({ data: { employeeId: employee.id } });
  const token = jwt.sign({ sessionId: session.id }, process.env.JWT_SECRET as string, {
    expiresIn: "1h",
  });
  return { employee, session, token, password };
}

export async function createClient(overrides: Partial<{ name: string; phone: string }> = {}) {
  counter += 1;
  const shop = await getTestShop();
  return prisma.client.create({
    data: {
      name: overrides.name ?? `Client ${counter}`,
      phone: overrides.phone ?? `06${counter}`,
      shopId: shop.id,
    },
  });
}

export async function createArticle(overrides: Partial<{ name: string; category: string; price: number }> = {}) {
  counter += 1;
  const shop = await getTestShop();
  return prisma.article.create({
    data: {
      name: overrides.name ?? `Article ${counter}`,
      category: overrides.category ?? "Test",
      price: overrides.price ?? 1000,
      shopId: shop.id,
    },
  });
}

export async function createStockItem(
  overrides: Partial<{ name: string; unit: string; quantity: number; minThreshold: number }> = {}
) {
  counter += 1;
  const shop = await getTestShop();
  return prisma.stockItem.create({
    data: {
      name: overrides.name ?? `Stock ${counter}`,
      unit: overrides.unit ?? "unité",
      quantity: overrides.quantity ?? 10,
      minThreshold: overrides.minThreshold ?? 2,
      shopId: shop.id,
    },
  });
}
