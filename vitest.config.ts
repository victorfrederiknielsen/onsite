import { defineConfig } from "vitest/config";

// One test run for the whole repository. Each package keeps its tests next
// to its code as *.test.ts. The overlay's tests pick a DOM with a
// `// @vitest-environment happy-dom` line at the top of the file.
export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "packages/*/dev/**/*.test.ts", "test/e2e/**/*.test.ts"],
    testTimeout: 20_000,
  },
});
