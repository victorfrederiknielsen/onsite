// Test-only entry: `@useonsite/vite/internal`. It points at the source and is
// not in the published files. The e2e tests use it to inject a core.

export { createPlugin, type Internal } from "./plugin.ts";
