import { PrismaClient } from "@prisma/client";

function createPrisma(): PrismaClient {
  const tursoUrl = process.env.TURSO_DATABASE_URL;
  if (!tursoUrl) {
    // Local dev and the test suite keep using the plain SQLite file. The
    // driver-adapter preview feature in schema.prisma does not change that
    // default — it only makes the adapter path available when configured.
    return new PrismaClient();
  }

  // Vercel Functions have no persistent filesystem, so production points at
  // Turso (libSQL over HTTP) via the Vercel Marketplace integration. Prisma's
  // own query engine cannot open a `libsql://` URL; the JS driver adapter can.
  // These are deliberately required: a half-configured deployment should fail
  // loudly at cold start instead of silently reading an empty local file.
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!authToken && tursoUrl.startsWith("libsql://")) {
    throw new Error("TURSO_DATABASE_URL is set but TURSO_AUTH_TOKEN is missing.");
  }

  // Imported lazily so local dev/tests never load the libSQL driver (and so a
  // missing production dependency can't break the dev workflow).
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PrismaLibSQL } = require("@prisma/adapter-libsql") as typeof import("@prisma/adapter-libsql");
  const { createClient } = require("@libsql/client") as typeof import("@libsql/client");

  const libsql = createClient({ url: tursoUrl, authToken });
  const adapter = new PrismaLibSQL(libsql);
  return new PrismaClient({ adapter });
}

export const prisma = createPrisma();
