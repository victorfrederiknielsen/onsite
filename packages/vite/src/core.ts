// Where the plugin makes its core. This is the one place that changes when
// the real core (T-001) and the real agent (T-002) merge.

import { FakeAgent } from "@onsite/agent";
import type { OnsiteCore } from "@onsite/core";
import { createStandin, standinTools } from "./standin.ts";

/** What the plugin knows when it makes the core. */
export interface CoreInput {
  /** The Vite root, absolute. */
  root: string;
  /** The source folders, relative to root. */
  src: string[];
  /** The model for the agent, from the plugin's options. */
  model?: string | undefined;
}

/** The reply of the stand-in's agent: it changes nothing. */
const NOT_CONNECTED =
  "The agent is not connected yet: this build of Onsite runs a stand-in core (T-003). Nothing was changed.";

/**
 * Makes the core of a dev server.
 *
 * At the merge of T-001 and T-002, replace the `return` below with:
 *
 *   return createCore({ root: o.root, src: o.src, agent: createClaudeAgent({ model: o.model }), makeTools: createTools });
 *
 * with `createCore` from "@onsite/core" and `createClaudeAgent` and
 * `createTools` from "@onsite/agent".
 */
export async function makeCore(o: CoreInput): Promise<OnsiteCore> {
  return createStandin({
    root: o.root,
    src: o.src,
    agent: new FakeAgent({ steps: [], reply: NOT_CONNECTED }),
    makeTools: standinTools,
  });
}
