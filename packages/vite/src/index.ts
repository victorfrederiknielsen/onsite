import type { OnsiteOptions } from "@onsite/core";
import type { Plugin } from "vite";

export type { OnsiteOptions } from "@onsite/core";

/** The Onsite Vite plugin. Stream C builds it (work/tickets/T-003). */
export default function onsite(_opts: OnsiteOptions = {}): Plugin {
  return { name: "onsite", apply: "serve" };
}
