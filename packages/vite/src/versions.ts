// The Vite versions that the real-server tests run against: 6 (the oldest
// that the plugin supports) and the latest. Test-only.
//
// Vite 6 and its React plugin (5.x) live in test/vite6 with their own
// install (scripts/vite6.mjs runs it after the root install). That React
// plugin imports "vite" from its own folder, so it gets Vite 6. When the
// folder is not installed, the Vite 6 run is left out.

import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer, type InlineConfig, type ViteDevServer, version } from "vite";

export interface ViteVersion {
  name: string;
  /** The version that runs, such as "6.4.6". */
  version: string;
  createServer: (c: InlineConfig) => Promise<ViteDevServer>;
  react: () => unknown;
}

const latest: ViteVersion = { name: "latest", version, createServer, react: () => react() };

const six = new URL("../test/vite6/package.json", import.meta.url);

async function vite6(): Promise<ViteVersion | null> {
  if (!existsSync(new URL("node_modules/vite/package.json", six))) return null;
  const require = createRequire(six);
  const load = (id: string) => import(pathToFileURL(require.resolve(id)).href);
  const v = (await load("vite")) as { createServer: ViteVersion["createServer"]; version: string };
  const r = (await load("@vitejs/plugin-react")) as { default: () => unknown };
  return { name: "6", version: v.version, createServer: v.createServer, react: () => r.default() };
}

/** Each Vite version that this machine can run the tests on. */
export async function versions(): Promise<ViteVersion[]> {
  const v6 = await vite6();
  if (!v6) console.warn("[onsite] Vite 6 is not installed in packages/vite/test/vite6: its test run is left out.");
  return v6 ? [v6, latest] : [latest];
}
