// @useonsite/vite: the Onsite plugin for Vite.
//
//   import onsite from "@useonsite/vite";
//   export default defineConfig({ plugins: [onsite(), react()] });

import type { OnsiteOptions, WsEvents } from "@onsite/core";
import type { Plugin } from "vite";
import { createPlugin } from "./plugin.ts";

export type { OnsiteOptions } from "@onsite/core";

// Types `server.ws.send` and `import.meta.hot.on` for Onsite's events.
declare module "vite" {
  interface CustomEventMap {
    "onsite:state": WsEvents["onsite:state"];
    "onsite:text": WsEvents["onsite:text"];
    "onsite:flash": WsEvents["onsite:flash"];
    "onsite:look": WsEvents["onsite:look"];
  }
}

/** The Onsite plugin. It works in `vite serve` only. Put it before the React plugin. */
export default function onsite(opts: OnsiteOptions = {}): Plugin {
  return createPlugin(opts);
}
