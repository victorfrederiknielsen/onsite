// The build of the published package: `npm run build -w packages/vite`.
//
// - dist/index.js and dist/index.d.ts: the plugin for Node, with
//   @onsite/core and @onsite/agent bundled in. Vite, the Agent SDK, zod,
//   @babel/parser and magic-string stay external.
// - dist/overlay.js: the overlay for the browser, from @onsite/overlay, with
//   everything bundled in. The plugin serves it at /__onsite/overlay.js.

import { fileURLToPath } from "node:url";
import { defineConfig } from "tsdown";

const overlay = fileURLToPath(new URL("../overlay/src/index.ts", import.meta.url));

export default defineConfig([
  {
    entry: { index: "src/index.ts" },
    platform: "node",
    format: "esm",
    target: "node20.19",
    outDir: "dist",
    clean: true,
    dts: true,
    deps: {
      alwaysBundle: [/^@onsite\//],
      // zod stays external: the Agent SDK takes it as a peer, so both must share one copy.
      neverBundle: ["vite", /^vite\//, "@anthropic-ai/claude-agent-sdk", "zod", "@babel/parser", "magic-string"],
    },
  },
  {
    entry: { overlay },
    platform: "browser",
    format: "esm",
    target: "es2022",
    outDir: "dist",
    clean: false,
    dts: false,
    deps: { alwaysBundle: [/.*/], onlyBundle: false },
  },
]);
