// `npm run seed` is documented as a local command run straight from the repo
// (see README "First-time setup"), so it has to load server/.env itself: tsx
// does not, unlike src/index.ts which imports this same module. On Vercel the
// platform supplies the variables, and dotenv never overrides an
// already-defined variable, so this stays a no-op there.
import "dotenv/config";
import { prisma } from "../src/prisma";
import { seedDatabase } from "../src/seed";

seedDatabase(prisma)
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
