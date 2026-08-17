import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const adminEmail = "admin@pressing.local";
  const existingAdmin = await prisma.employee.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    await prisma.employee.create({
      data: {
        name: "Administrateur",
        email: adminEmail,
        passwordHash: await bcrypt.hash("admin123", 10),
        role: "ADMIN",
      },
    });
    console.log(`Compte admin créé: ${adminEmail} / admin123`);
  }

  const articles = [
    { name: "Chemise", category: "Repassage", price: 500 },
    { name: "Pantalon", category: "Repassage", price: 600 },
    { name: "Costume 2 pièces", category: "Nettoyage à sec", price: 3500 },
    { name: "Robe", category: "Nettoyage à sec", price: 2000 },
    { name: "Couverture", category: "Lavage", price: 2500 },
    { name: "Rideau", category: "Lavage", price: 3000 },
  ];

  for (const article of articles) {
    const existing = await prisma.article.findFirst({ where: { name: article.name } });
    if (!existing) {
      await prisma.article.create({ data: article });
    }
  }
  console.log("Articles de démonstration créés.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
