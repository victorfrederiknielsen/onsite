import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { fakeOnsite } from "./fake-server.ts";

// The overlay alone, against the fake server: `npm run dev:overlay`.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [fakeOnsite({ entry: fileURLToPath(new URL("../src/index.ts", import.meta.url)) })],
  server: { port: 5198 },
});
