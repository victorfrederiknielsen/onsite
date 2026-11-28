// Where the plugin makes its core: the real core (T-001) with the Claude
// agent and its file tools (T-002). Tests inject a core instead, through
// the plugin's internal `core` option (plugin.ts, Internal).

import { createClaudeAgent, createTools } from "@onsite/agent";
import { createCore, type OnsiteCore } from "@onsite/core";

/** What the plugin knows when it makes the core. */
export interface CoreInput {
  /** The Vite root, absolute. */
  root: string;
  /** The source folders, relative to root. */
  src: string[];
  /** The model for the agent, from the plugin's options. */
  model?: string | undefined;
}

/** Makes the core of a dev server. The agent runs in the Vite root. */
export function makeCore(o: CoreInput): Promise<OnsiteCore> {
  const agent = createClaudeAgent(o.model ? { model: o.model, cwd: o.root } : { cwd: o.root });
  return createCore({ root: o.root, src: o.src, agent, makeTools: createTools });
}
