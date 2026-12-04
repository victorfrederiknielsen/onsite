// The routes under /__onsite/ (contracts.ts, Routes). JSON in and out. A
// GET reads its request from the query parameters; a POST from a JSON body.
// Every route checks that the request is same-origin. An error answers with
// the OnsiteError's status and an ErrorBody.

import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type ErrorBody,
  type ErrorCode,
  LOOK_BODY_MAX,
  type OnsiteCore,
  OnsiteError,
  ROUTE_PREFIX,
  type RouteKey,
  type Routes,
  STATUS,
} from "@onsite/core";
import { sameOrigin } from "./origin.ts";

/** The largest request body, in bytes. */
const MAX_BODY = 1 << 20;

/** A route's handler: the request in, the response out. */
export type Handler<K extends RouteKey> = (req: Routes[K]["req"]) => Promise<Routes[K]["res"]> | Routes[K]["res"];
export type Handlers = { [K in RouteKey]: Handler<K> };

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

/** Answers an error as an ErrorBody with its status. */
export function sendError(res: ServerResponse, e: unknown) {
  const code = (e as { code?: unknown })?.code;
  if (e instanceof OnsiteError || (typeof code === "string" && code in STATUS)) {
    const c = code as ErrorCode;
    const body: ErrorBody = { error: { code: c, message: (e as Error).message } };
    return send(res, STATUS[c], body);
  }
  const body: ErrorBody = { error: { code: "internal", message: (e as Error)?.message ?? String(e) } };
  send(res, 500, body);
}

async function readBody(req: IncomingMessage, max = MAX_BODY): Promise<string> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > max) throw new OnsiteError("too_large", "The request body is too large.");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const bad = (message: string) => new OnsiteError("bad_request", message);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (o: Record<string, unknown>, k: string, opt = false) => {
  if (opt && o[k] === undefined) return;
  if (typeof o[k] !== "string") throw bad(`${k} must be a string.`);
};

/** Checks the shape of each route's request, before the core sees it. */
const checks: Partial<Record<RouteKey, (o: Record<string, unknown>) => void>> = {
  "POST ask": (o) => {
    str(o, "message");
    if (!isObj(o.context)) throw bad("context must be an object.");
    if (o.count !== undefined && typeof o.count !== "number") throw bad("count must be a number.");
    str(o, "base", true);
    str(o, "ask", true);
    str(o, "title", true);
  },
  "POST stop": (o) => str(o, "run"),
  "POST cancel": (o) => str(o, "run"),
  "POST show": (o) => {
    str(o, "take");
    str(o, "run", true);
  },
  "POST keep": (o) => str(o, "take"),
  "POST skip": (o) => str(o, "take"),
  "POST again": (o) => str(o, "take"),
  "POST undo": (o) => str(o, "change"),
  "POST comment": (o) => {
    str(o, "text");
    if (!isObj(o.stamp) || typeof o.stamp.src !== "string") throw bad("stamp.src must be a string.");
  },
  "POST resolve": (o) => {
    str(o, "id");
    if (typeof o.resolved !== "boolean") throw bad("resolved must be true or false.");
  },
  "GET diff": (o) => {
    str(o, "take");
    str(o, "path");
  },
  "POST export": (o) => {
    if (!Array.isArray(o.takes)) throw bad("takes must be a list.");
  },
  // A save of the prefs may name any of their fields; the core merges it into the saved prefs and checks each value.
  "POST prefs": (o) => str(o, "scheme", true),
  "POST preset": (o) => {
    str(o, "id", true);
    str(o, "name");
    str(o, "message");
    if (o.count !== undefined && typeof o.count !== "number") throw bad("count must be a number.");
  },
  "POST delete-preset": (o) => str(o, "id"),
  "POST option": (o) => {
    str(o, "take");
    str(o, "option");
    if (typeof o.value !== "string" && typeof o.value !== "number") throw bad("value must be a string or a number.");
  },
  "POST look": (o) => {
    str(o, "id");
    if (o.page !== undefined && !isObj(o.page)) throw bad("page must be an object.");
    if (o.elements !== undefined && !Array.isArray(o.elements)) throw bad("elements must be a list.");
  },
};

/** The route key of a path under ROUTE_PREFIX, such as "GET state", or "" when the path is not a route. */
export function routeKey(method: string | undefined, path: string): string {
  if (!path.startsWith(ROUTE_PREFIX)) return "";
  return `${method ?? "GET"} ${path.slice(ROUTE_PREFIX.length)}`;
}

/**
 * Answers one request to a route. `handlers` gives each route's work;
 * `ready` waits for the core. It answers every error itself.
 */
export async function serveRoute(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  query: URLSearchParams,
  handlers: Handlers,
  ready: () => Promise<OnsiteCore>,
): Promise<void> {
  try {
    if (!sameOrigin(req)) throw new OnsiteError("bad_origin", "Only the dev server's own page may call Onsite.");
    const key = routeKey(req.method, path);
    if (!Object.hasOwn(handlers, key)) throw new OnsiteError("not_found", `No route ${key}.`);
    let input: unknown;
    if (req.method === "GET") {
      input = Object.fromEntries(query);
    } else {
      // A look carries pictures: its body may be larger.
      const text = await readBody(req, key === "POST look" ? LOOK_BODY_MAX : MAX_BODY);
      try {
        input = text ? JSON.parse(text) : {};
      } catch {
        throw bad("The body is not JSON.");
      }
    }
    if (!isObj(input)) throw bad("The request must be a JSON object.");
    checks[key as RouteKey]?.(input);
    await ready();
    const handler = handlers[key as RouteKey] as Handler<RouteKey>;
    send(res, 200, await handler(input as never));
  } catch (e) {
    sendError(res, e);
  }
}
