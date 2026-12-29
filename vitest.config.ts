import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // The database tests share one server, so files take turns.
    fileParallelism: false,
    coverage: {
      include: ["core/**", "server/**"],
      exclude: ["server/main.ts"],
      thresholds: { lines: 90, branches: 80 },
    },
  },
});
