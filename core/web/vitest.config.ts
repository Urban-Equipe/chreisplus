import { defineConfig } from "vitest/config";

export default defineConfig({
  // Keep Vitest on its own Vite config so astro.config.ts (which requires
  // CHREISPLUS_INSTANCE) is never loaded during unit tests.
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // build-*.test.ts and ssr-*.test.ts both run `astro build` into dist/;
    // parallel test files would corrupt that output.
    fileParallelism: false,
    // One fork per file resets Vitest's ~60s birpc heartbeat; a single file with
    // many execSync builds can exceed that cliff on CI (vitest-dev/vitest#6129).
    pool: "forks",
    // SSR suites build in beforeAll; describe timeout alone does not cover hooks.
    hookTimeout: 120_000,
  },
});
