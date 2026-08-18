import { defineConfig } from "vitest/config";
import { TEST_DB_PATH } from "./tests/testDbPath";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    fileParallelism: false,
    testTimeout: 20000,
    env: {
      DATABASE_URL: `file:${TEST_DB_PATH}`,
      JWT_SECRET: "test-secret",
      PORT: "4001",
      NODE_ENV: "test",
    },
  },
});
