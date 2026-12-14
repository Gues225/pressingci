import { beforeEach, afterAll } from "vitest";
import { prisma } from "../src/prisma";

beforeEach(async () => {
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.article.deleteMany();
  await prisma.client.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.stockItem.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.session.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.shop.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});
