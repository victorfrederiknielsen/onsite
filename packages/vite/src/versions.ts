// The Vite versions that the real-server tests run against: 6 (the oldest
// that the plugin supports) and the latest. Test-only.
//
// Vite 6 and its React plugin (5.x) are installed under the aliases `vite6`
// and `vite6-plugin-react`. That React plugin imports "vite" and reads it to
// choose between esbuild and Rolldown, so it must get Vite 6, not the
// workspace's latest Vite. A module resolve hook sends its imports of
// "vite" to "vite6". The hook needs Node 22.15 or later; on an older Node,
// the Vite 6 run is left out.

import { registerHooks } from "node:module";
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

let hooked = false;

/** Sends the imports of "vite" from the Vite 6 React plugin to Vite 6. */
function hookVite6(): boolean {
  if (hooked) return true;
  if (typeof registerHooks !== "function") return false;
  registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.includes("/node_modules/vite6-plugin-react/") && /^vite(\/|$)/.test(specifier)) {
        return next(specifier.replace(/^vite/, "vite6"), context);
      }
      return next(specifier, context);
    },
  });
  hooked = true;
  return true;
}

async function vite6(): Promise<ViteVersion | null> {
  if (!hookVite6()) return null;
  const v = (await import("vite6")) as unknown as { createServer: ViteVersion["createServer"]; version: string };
  const r = (await import("vite6-plugin-react")) as unknown as { default: () => unknown };
  return { name: "6", version: v.version, createServer: v.createServer, react: () => r.default() };
}

/** Each Vite version that this machine can run the tests on. */
export async function versions(): Promise<ViteVersion[]> {
  const six = await vite6();
  return six ? [six, latest] : [latest];
}
