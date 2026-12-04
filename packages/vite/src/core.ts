// Where the plugin makes its core: the real core with the Claude
// agent and its file tools. Tests inject a core instead, through
// the plugin's internal `core` option (plugin.ts, Internal).

import { readFileSync } from "node:fs";
import { basePackages, createClaudeAgent, createTools } from "@onsite/agent";
import { createCore, type OnsiteCore } from "@onsite/core";
import { installedOf } from "./packages.ts";

/** What the plugin knows when it makes the core. */
export interface CoreInput {
  /** The Vite root, absolute. */
  root: string;
  /** The source folders, relative to root. */
  src: string[];
  /** The model for the agent, from the plugin's options. */
  model?: string | undefined;
  /** How many pages can answer a look now: the dev server's WebSocket clients. */
  pages?: () => number;
}

/**
 * The @useonsite/vite version. Both this file (src/core.ts) and the published
 * bundle (dist/index.mjs) sit one folder below the package.json.
 */
export function pluginVersion(): string {
  try {
    const v = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: unknown })
      .version;
    return typeof v === "string" ? v : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

/** Makes the core of a dev server. The agent runs in the Vite root. */
export function makeCore(o: CoreInput): Promise<OnsiteCore> {
  const agent = createClaudeAgent(o.model ? { model: o.model, cwd: o.root } : { cwd: o.root });
  return createCore({
    root: o.root,
    src: o.src,
    agent,
    makeTools: createTools,
    // The design base's packages that the app lists, read from the Vite root on each run.
    designPackages: (base) => installedOf(o.root, basePackages(base)),
    version: pluginVersion(),
    ...(o.model ? { model: o.model } : {}),
    ...(o.pages ? { pages: o.pages } : {}),
  });
}
