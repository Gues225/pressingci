// Regenerate src/tursoSchema.ts from the Prisma schema.
//
// Prisma Migrate cannot drive a libSQL/Turso URL (`prisma migrate deploy` uses
// the query engine's file driver, not the JS driver adapter). The supported
// path for Turso is `prisma migrate diff --from-empty --to-schema-datamodel`
// followed by executing the SQL through a libSQL client — see README.
//
// The generated statements are made idempotent so the Vercel function can run
// them on every cold start: a fresh database gets the full schema, an existing
// one keeps its data. Run this script again after changing schema.prisma, then
// add an idempotent `ALTER TABLE ... ADD COLUMN` (or equivalent) to the
// generated file for changes to tables that already exist.
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.resolve(here, "..");
const prismaBin = process.platform === "win32" ? "npx.cmd" : "npx";

const raw = execSync(
  `${prismaBin} prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`,
  { cwd: serverDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
);

const sql = raw
  .replace(/CREATE TABLE "/g, 'CREATE TABLE IF NOT EXISTS "')
  .replace(/CREATE UNIQUE INDEX "/g, 'CREATE UNIQUE INDEX IF NOT EXISTS "')
  .replace(/CREATE INDEX "/g, 'CREATE INDEX IF NOT EXISTS "')
  .trim();

if (sql.includes("`") || sql.includes("${")) {
  throw new Error("Generated SQL contains a template-literal delimiter; cannot embed it safely.");
}

const out = `// GENERATED FILE — do not edit by hand.\n` +
  `// Regenerate with: npm run db:generate:schema\n` +
  `// See scripts/generate-turso-schema.mjs for why this exists.\n` +
  `export const TURSO_SCHEMA_SQL = \`\n${sql}\n\`\n`;

writeFileSync(path.join(serverDir, "src", "tursoSchema.ts"), out, "utf8");
console.log("Wrote src/tursoSchema.ts");
