import { existsSync, unlinkSync } from "node:fs";
import { execSync } from "node:child_process";
import { TEST_DB_PATH } from "./testDbPath";

export default function setup() {
  for (const suffix of ["", "-journal"]) {
    const file = `${TEST_DB_PATH}${suffix}`;
    if (existsSync(file)) unlinkSync(file);
  }

  execSync("npx prisma db push --skip-generate", {
    cwd: __dirname + "/..",
    env: { ...process.env, DATABASE_URL: `file:${TEST_DB_PATH}` },
    stdio: "inherit",
  });
}
