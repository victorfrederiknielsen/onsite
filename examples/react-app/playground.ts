// The playground plugin: a tiny Vite plugin for the example app only. It
// serves POST /__playground/reset, which puts the app back to the version in
// git (scripts/reset.mjs) and then restarts the dev server. The restart
// starts Onsite's core again from an empty log, and Vite's client reloads
// the page with the pristine app.
//
// It is not part of Onsite. It lives here so that "Reset playground" in
// Ledgerly's sidebar works in `npm run dev`.

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";
import { describeReset, NotGitError, resetPlayground } from "./scripts/reset.mjs";

export const RESET_PATH = "/__playground/reset";

/** The request fields that the origin check reads. */
export interface RequestLike {
  method?: string | undefined;
  headers: Record<string, string | string[] | undefined>;
}

const header = (req: RequestLike, k: string) => {
  const v = req.headers[k];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * Says whether a request comes from the dev server's own page. It copies
 * the approach of Onsite's routes (packages/vite/src/origin.ts): a browser
 * sends Origin on every POST and Sec-Fetch-Site on every fetch, so another
 * site, or another page on localhost, cannot reset the playground.
 */
export function sameOrigin(req: RequestLike): boolean {
  // Over HTTPS, Vite serves HTTP/2, which names the host in :authority, not Host.
  const host = header(req, "host") ?? header(req, ":authority");
  if (!host) return false;
  const origin = header(req, "origin");
  // The dev server may run on http or https; the host and port must match either way.
  if (origin !== undefined && origin !== `http://${host}` && origin !== `https://${host}`) return false;
  const site = header(req, "sec-fetch-site");
  if (site !== undefined && site !== "same-origin") return false;
  // A POST must prove where it comes from.
  if (req.method !== "GET" && req.method !== "HEAD" && origin === undefined) return false;
  return true;
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
};

export interface PlaygroundOptions {
  /** Runs the reset. Default: resetPlayground() on the Vite root. Tests replace it. */
  reset?: (root: string) => ReturnType<typeof resetPlayground>;
}

export function playground(opts: PlaygroundOptions = {}): Plugin {
  const reset = opts.reset ?? resetPlayground;
  let busy = false;

  const handle = (server: ViteDevServer, req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return send(res, 405, { error: "Use POST." });
    }
    if (!sameOrigin(req)) return send(res, 403, { error: "Only the app's own page can reset the playground." });
    if (busy) return send(res, 409, { error: "A reset is already running." });
    busy = true;
    let lines: string[];
    try {
      lines = describeReset(reset(server.config.root));
    } catch (e) {
      busy = false;
      const msg = e instanceof Error ? e.message : String(e);
      server.config.logger.error(`[playground] the reset failed: ${msg}`, { timestamp: true });
      return send(res, e instanceof NotGitError ? 409 : 500, { error: msg });
    }
    for (const line of lines) server.config.logger.info(`[playground] ${line}`, { timestamp: true });
    // Answer first, then restart: the restart closes this server's connections.
    res.once("finish", () => {
      server.restart().catch((e: unknown) => {
        busy = false;
        server.config.logger.error(`[playground] the restart failed: ${e}`, { timestamp: true });
      });
    });
    send(res, 200, { reset: lines });
  };

  return {
    name: "ledgerly-playground",
    apply: "serve",
    configureServer(server) {
      // A restart with an inline config calls this again on the same plugin.
      busy = false;
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        if (path !== RESET_PATH) return next();
        handle(server, req, res);
      });
    },
  };
}
