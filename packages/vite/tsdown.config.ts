// The build of the published package: `npm run build -w packages/vite`.
// The package's build script first builds the overlay
// (`npm run build -w @onsite/overlay`), then runs tsdown.
//
// - dist/index.mjs and dist/index.d.mts: the plugin for Node, with
//   @onsite/core and @onsite/agent bundled in. Vite, the Agent SDK, zod,
//   @babel/parser and magic-string stay external.
// - dist/overlay.js: the overlay's own bundle (packages/overlay/dist), copied.
//   The plugin serves it at /__onsite/overlay.js.

import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { index: "src/index.ts" },
  platform: "node",
  format: "esm",
  target: "node22.18",
  outDir: "dist",
  clean: true,
  dts: true,
  deps: {
    alwaysBundle: [/^@onsite\//],
    // zod stays external: the Agent SDK takes it as a peer, so both must share one copy.
    neverBundle: ["vite", /^vite\//, "@anthropic-ai/claude-agent-sdk", "zod", "@babel/parser", "magic-string"],
  },
  copy: [{ from: "../overlay/dist/overlay.js", to: "dist" }],
});
