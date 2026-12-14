// `npm run seed` is documented as a local command run straight from the repo
// (see README "First-time setup"), so it has to load server/.env itself: tsx
// does not, unlike src/index.ts which imports this same module. In the
// container the platform supplies the variables, and dotenv never overrides
// an already-defined variable, so this stays a no-op there.
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { PASSWORD_MIN_LENGTH } from "../src/password";

const prisma = new PrismaClient();

const isProduction = process.env.NODE_ENV === "production";

// Fixed id so the data migration that backfilled pre-multi-laverie rows and
// this seed agree on the same shop instead of creating a second one.
const DEFAULT_SHOP_ID = "shop_principal";

async function main() {
  const defaultShop = await prisma.shop.upsert({
    where: { id: DEFAULT_SHOP_ID },
    update: {},
    create: { id: DEFAULT_SHOP_ID, name: process.env.SHOP_NAME ?? "Pressing principal" },
  });

  // In production there is deliberately NO default credentials. A public repo
  // shipping admin@pressing.local / admin123 would be an immediate full-admin
  // takeover on any new deployment. The operator must supply both variables;
  // if they don't, no admin is created and the app simply has no login yet.
  const adminEmail = process.env.ADMIN_EMAIL ?? (isProduction ? undefined : "admin@pressing.local");
  const adminPassword =
    process.env.ADMIN_PASSWORD ?? (isProduction ? undefined : "admin123");

  if (!adminEmail || !adminPassword) {
    console.log(
      "Aucun compte admin créé : definissez ADMIN_EMAIL et ADMIN_PASSWORD (12 caracteres minimum) au premier demarrage."
    );
  } else {
    if (isProduction && adminPassword.length < PASSWORD_MIN_LENGTH) {
      throw new Error(
        `ADMIN_PASSWORD doit contenir au moins ${PASSWORD_MIN_LENGTH} caracteres en production.`
      );
    }

    const existingAdmin = await prisma.employee.findUnique({ where: { email: adminEmail } });
    if (!existingAdmin) {
      await prisma.employee.create({
        data: {
          name: "Administrateur",
          email: adminEmail,
          passwordHash: await bcrypt.hash(adminPassword, 10),
          role: "ADMIN",
          // The bootstrap password is known to whoever deployed the app.
          // Force a change before the account can do anything else.
          mustChangePassword: isProduction,
        },
      });
      // Never echo the password itself: container logs are often retained
      // and visible to more people than the operator.
      console.log(`Compte admin cree: ${adminEmail}`);
    }
  }

  if (isProduction) {
    // Remediation for instances deployed before this change: the old seed
    // created admin@pressing.local / admin123 on every boot. If that account
    // still has the documented password, flag it so the next login is forced
    // through the change-password screen instead of leaving a public
    // credential with full admin rights.
    const legacy = await prisma.employee.findUnique({
      where: { email: "admin@pressing.local" },
    });
    if (legacy && !legacy.mustChangePassword && (await bcrypt.compare("admin123", legacy.passwordHash))) {
      await prisma.employee.update({
        where: { id: legacy.id },
        data: { mustChangePassword: true },
      });
      console.log(
        "ATTENTION : le compte admin@pressing.local utilise encore le mot de passe par defaut. Changement force a la prochaine connexion."
      );
    }

    // Demo catalog items are useful for local discovery but not in a real
    // shop's database.
    console.log("Articles de demonstration non crees en production.");
    return;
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
    const existing = await prisma.article.findFirst({
      where: { name: article.name, shopId: defaultShop.id },
    });
    if (!existing) {
      await prisma.article.create({ data: { ...article, shopId: defaultShop.id } });
    }
  }
  console.log("Articles de démonstration créés.");

  const stockItems = [
    { name: "Lessive liquide", unit: "L", quantity: 20, minThreshold: 5 },
    { name: "Détachant", unit: "L", quantity: 5, minThreshold: 1 },
    { name: "Housse plastique", unit: "pièce", quantity: 200, minThreshold: 50 },
  ];
  for (const item of stockItems) {
    const existing = await prisma.stockItem.findFirst({
      where: { name: item.name, shopId: defaultShop.id },
    });
    if (!existing) {
      await prisma.stockItem.create({ data: { ...item, shopId: defaultShop.id } });
    }
  }
  console.log("Produits de démonstration créés.");

  // Treatment recipes: what one unit of an article consumes. Small quantities
  // on purpose — a few demo orders must not drain the demo stock.
  const recipes: { article: string; products: { name: string; quantity: number }[] }[] = [
    {
      article: "Chemise",
      products: [
        { name: "Lessive liquide", quantity: 0.02 },
        { name: "Housse plastique", quantity: 1 },
      ],
    },
    {
      article: "Couverture",
      products: [{ name: "Lessive liquide", quantity: 0.1 }],
    },
    {
      article: "Costume 2 pièces",
      products: [
        { name: "Détachant", quantity: 0.05 },
        { name: "Housse plastique", quantity: 1 },
      ],
    },
  ];
  for (const recipe of recipes) {
    const article = await prisma.article.findFirst({
      where: { name: recipe.article, shopId: defaultShop.id },
    });
    if (!article) continue;
    // Never overwrite a recipe the owner edited in the app.
    const existing = await prisma.articleProduct.count({ where: { articleId: article.id } });
    if (existing > 0) continue;
    for (const line of recipe.products) {
      const stockItem = await prisma.stockItem.findFirst({
        where: { name: line.name, shopId: defaultShop.id },
      });
      if (!stockItem) continue;
      await prisma.articleProduct.create({
        data: {
          shopId: defaultShop.id,
          articleId: article.id,
          stockItemId: stockItem.id,
          quantity: line.quantity,
        },
      });
    }
  }
  console.log("Recettes de démonstration créées.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
