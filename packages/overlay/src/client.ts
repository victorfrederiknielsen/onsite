// The overlay's link to the Onsite server: a typed client for the routes
// under /__onsite/ (contracts.ts, Routes) and for the server's events
// (WsEvents), which arrive through a hot context of Vite's own client.

import type { ErrorBody, ErrorCode, RouteKey, Routes, ThreadState, WsEventName, WsEvents } from "@onsite/core";
import { OVERLAY_PATH, ROUTE_PREFIX } from "@onsite/core";

/** An error answer of the server, or a request that did not reach it. */
export class RouteError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  constructor(code: ErrorCode, message: string, status: number) {
    super(message);
    this.name = "RouteError";
    this.code = code;
    this.status = status;
  }
}

/** The typed client for every route of the contract. */
export interface Client {
  call<K extends RouteKey>(key: K, req: Routes[K]["req"]): Promise<Routes[K]["res"]>;
}

export interface HttpClientOptions {
  /** For tests: the fetch to use. Default: the page's fetch. */
  fetch?: typeof fetch;
  /** Default ROUTE_PREFIX. */
  prefix?: string;
}

/**
 * Makes a client over HTTP. Requests are same-origin. A GET sends its
 * request as query parameters, a POST as a JSON body. An error answer
 * throws a RouteError with the ErrorBody's code and message.
 */
export function httpClient(opts: HttpClientOptions = {}): Client {
  const prefix = opts.prefix ?? ROUTE_PREFIX;
  return {
    async call(key, req) {
      const [method, path] = key.split(" ") as ["GET" | "POST", string];
      let url = prefix + path;
      const init: RequestInit = { method, credentials: "same-origin", headers: { Accept: "application/json" } };
      if (method === "GET") {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(req as Record<string, unknown>)) if (v !== undefined) q.set(k, String(v));
        const s = q.toString();
        if (s) url += `?${s}`;
      } else {
        init.headers = { Accept: "application/json", "Content-Type": "application/json" };
        init.body = JSON.stringify(req);
      }
      let res: Response;
      try {
        res = await (opts.fetch ?? fetch)(url, init);
      } catch (e) {
        throw new RouteError("internal", `Onsite did not answer: ${(e as Error).message}`, 0);
      }
      const body = (await res.json().catch(() => null)) as unknown;
      if (!res.ok) {
        const err = (body as Partial<ErrorBody> | null)?.error;
        throw new RouteError(err?.code ?? "internal", err?.message ?? `Onsite answered ${res.status}.`, res.status);
      }
      return body as never;
    },
  };
}

/** The part of Vite's hot context that the overlay uses. */
export interface HotLike {
  on(event: string, cb: (data: unknown) => void): void;
}

/**
 * Loads a hot context from Vite's own client (`/@vite/client`), so the
 * overlay hears the server's events and Vite's `vite:afterUpdate`. The
 * import stays at run time: the bundle imports nothing else. Null when
 * the page has no Vite client.
 *
 * In source mode, Vite serves this file through its pipeline and gives it
 * a hot context of the page's own client. The import below would load a
 * second client there (Vite adds `?import` to it), with its own WebSocket,
 * whose `vite:afterUpdate` comes before the app's update (D9).
 */
export async function viteHot(owner: string = OVERLAY_PATH): Promise<HotLike | null> {
  if (import.meta.hot) return import.meta.hot;
  try {
    const path = "/@vite/client";
    const mod = (await import(/* @vite-ignore */ path)) as { createHotContext?: (owner: string) => HotLike };
    return mod.createHotContext?.(owner) ?? null;
  } catch {
    return null;
  }
}

/** Listens to one server event with its contract type. */
export function onEvent<E extends WsEventName>(hot: HotLike, event: E, cb: (data: WsEvents[E]) => void) {
  hot.on(event, (data) => cb(data as WsEvents[E]));
}

export interface ConnectionHandlers {
  /** The whole thread, after every logged event, and after each read of `GET state`. */
  state(s: ThreadState): void;
  /** The reply so far of the running run. */
  text(e: WsEvents["onsite:text"]): void;
  /** A write of the shown take landed by HMR. */
  flash(e: WsEvents["onsite:flash"]): void;
  /** Vite applied an HMR update. */
  afterUpdate(): void;
  /** Vite starts to apply an HMR update. */
  beforeUpdate?(): void;
  /** The core asks this tab for a look at the page. */
  look?(e: WsEvents["onsite:look"]): void;
  /** `GET state` failed. */
  error?(e: Error): void;
}

export interface Connection {
  /** Reads `GET state` now. */
  refresh(): Promise<void>;
}

/**
 * Connects the overlay to the server: it reads `GET state` at once, and
 * again each time Vite's WebSocket connects again. It passes the server's
 * events on. A state older than one already seen is dropped, so a slow
 * `GET state` never undoes a newer event.
 */
export function connect(client: Client, hot: HotLike | null, on: ConnectionHandlers): Connection {
  let seq = -1;
  let pushes = 0;
  const take = (s: ThreadState) => {
    if (s.seq < seq) return;
    seq = s.seq;
    on.state(s);
  };
  const refresh = async () => {
    const before = pushes;
    try {
      const s = await client.call("GET state", {});
      // A push that came while the read was out is newer than the read,
      // unless the read has a later seq.
      if (pushes !== before && s.seq < seq) return;
      seq = s.seq;
      on.state(s);
    } catch (e) {
      on.error?.(e as Error);
    }
  };
  if (hot) {
    onEvent(hot, "onsite:state", (s) => {
      pushes += 1;
      take(s);
    });
    onEvent(hot, "onsite:text", (e) => on.text(e));
    onEvent(hot, "onsite:flash", (e) => on.flash(e));
    onEvent(hot, "onsite:look", (e) => on.look?.(e));
    hot.on("vite:beforeUpdate", () => on.beforeUpdate?.());
    hot.on("vite:afterUpdate", () => on.afterUpdate());
    hot.on("vite:ws:connect", () => void refresh());
  }
  void refresh();
  return { refresh };
}
