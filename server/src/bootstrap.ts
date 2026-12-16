import { prisma } from "./prisma";
import { seedDatabase } from "./seed";
import { TURSO_SCHEMA_SQL } from "./tursoSchema";

// Vercel Functions have an ephemeral filesystem: there is no `dev.db` to
// migrate at boot and no long-lived process to run a one-off seed from. On a
// Turso deployment the first cold start therefore creates the schema and the
// bootstrap data itself. Everything is idempotent, so concurrent cold starts
// are harmless and later restarts keep the existing rows.
//
// Local development is untouched: without TURSO_DATABASE_URL the CLI commands
// (`prisma migrate dev`, `npm run seed`) own the file-backed database.
let ready: Promise<void> | undefined;

function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let quote: "'" | '"' | "`" | undefined;

  for (const line of sql.split(/\r?\n/)) {
    if (!quote && line.trimStart().startsWith("--")) continue;
    current += `${line}\n`;
  }

  for (let i = 0; i < current.length; i++) {
    const ch = current[i];
    if (quote) {
      if (ch === quote) {
        // Doubled quotes are an escaped quote inside a SQL string.
        if (current[i + 1] === quote) i++;
        else quote = undefined;
      }
    } else if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
    } else if (ch === ";") {
      const statement = current.slice(0, i).trim();
      if (statement) statements.push(statement);
      current = current.slice(i + 1);
      i = -1;
    }
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

async function prepareTurso(): Promise<void> {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) return;

  const { createClient } = require("@libsql/client") as typeof import("@libsql/client");
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

  // One statement per round trip: keeps PRAGMA/DDL semantics unambiguous and
  // makes a failure name the exact statement in the logs.
  for (const statement of splitStatements(TURSO_SCHEMA_SQL)) {
    await client.execute(statement);
  }

  await seedDatabase(prisma);
}

function assertProductionConfig(): void {
  if (process.env.NODE_ENV !== "production") return;
  const secret = process.env.JWT_SECRET ?? "";
  if (!secret || secret === "dev-only-change-this-secret") {
    throw new Error(
      "JWT_SECRET is unset or still the example value from .env.example — set a real secret before running in production."
    );
  }
  if (secret.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters in production.");
  }
}

export function ensureDatabaseReady(): Promise<void> {
  assertProductionConfig();
  if (!ready) {
    ready = prepareTurso().catch((error) => {
      // Allow a retry on the next invocation instead of permanently caching
      // a transient network failure from a cold start.
      ready = undefined;
      throw error;
    });
  }
  return ready;
}
