import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// The overlay's bundle: `npm run build -w packages/overlay` writes one ESM
// file, dist/overlay.js. It imports nothing at load time; at run time it
// imports Vite's own client (/@vite/client) for the hot context.
//
// The overlay uses only types and constants from @onsite/core. The alias
// points at contracts.ts, so nothing of the core's Node code (fence.ts and
// node:crypto) can reach the browser bundle.
export default defineConfig({
  resolve: {
    alias: { "@onsite/core": fileURLToPath(new URL("../core/src/contracts.ts", import.meta.url)) },
  },
  build: {
    lib: {
      entry: fileURLToPath(new URL("src/index.ts", import.meta.url)),
      formats: ["es"],
      fileName: () => "overlay.js",
    },
    outDir: fileURLToPath(new URL("dist", import.meta.url)),
    // dist/ also holds the type check's output: leave it.
    emptyOutDir: false,
    target: "es2022",
    minify: true,
    sourcemap: false,
    copyPublicDir: false,
  },
});
