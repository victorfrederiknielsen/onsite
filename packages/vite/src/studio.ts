// The side-by-side page (STUDIO_PATH): Onsite's own page, with the app in a
// frame and the chat beside it. The page is a small HTML shell. The overlay
// script draws everything in it (the overlay's studio.ts).
//
// The person opens the page: from the Onsite menu, which is a top-level
// navigation from the app's own origin, or by a typed URL. So its GET lets
// those through, where a data route accepts only a fetch from the page.
// Nothing cross-site gets it, and no page may put it in a frame.

import type { ServerResponse } from "node:http";
import { OVERLAY_PATH, STUDIO_ATTR } from "@onsite/core";
import type { RequestLike } from "./origin.ts";

const header = (req: RequestLike, k: string) => {
  const v = req.headers[k];
  return Array.isArray(v) ? v[0] : v;
};

/** Why the studio page refuses a request, or "" when it lets it through. */
export type StudioRefusal = "" | "method" | "origin";

/**
 * Checks a request for the studio page. It lets through a GET or a HEAD
 * that is a top-level navigation from the dev server's own origin
 * (Sec-Fetch-Site "same-origin"), or one that the person started, such as
 * a typed URL or a bookmark ("none"). A browser that sends no Fetch
 * Metadata, such as an old one or curl, gets the page too: the page holds
 * no data. It refuses a request from another site, a request that puts the
 * page in a frame, and an Origin that is not the dev server's.
 */
export function studioRefusal(req: RequestLike): StudioRefusal {
  if (req.method !== "GET" && req.method !== "HEAD") return "method";
  const host = header(req, "host") ?? header(req, ":authority");
  if (!host) return "origin";
  const origin = header(req, "origin");
  if (origin !== undefined && origin !== `http://${host}` && origin !== `https://${host}`) return "origin";
  const site = header(req, "sec-fetch-site");
  if (site !== undefined && site !== "same-origin" && site !== "none") return "origin";
  const dest = header(req, "sec-fetch-dest");
  if (dest !== undefined && dest !== "document") return "origin";
  return "";
}

/**
 * The studio page's HTML. `base` is Vite's base, such as "/" or "/app/".
 * The page holds no text from the request: the overlay script reads the
 * app's path from the URL itself.
 */
export function studioHtml(base: string): string {
  const src = `${base}${OVERLAY_PATH.slice(1)}`;
  return [
    "<!doctype html>",
    `<html lang="en" ${STUDIO_ATTR}="">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light dark">',
    "<title>Onsite · side by side</title>",
    "<style>html,body{margin:0;height:100%;overflow:hidden;background:#f1f1ef;}",
    "@media (prefers-color-scheme: dark){html,body{background:#111214;}}</style>",
    "</head>",
    "<body>",
    `<script type="module" src="${src}"></script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/** Answers a request for the studio page. */
export function serveStudio(req: RequestLike, res: ServerResponse, base: string): void {
  const refusal = studioRefusal(req);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (refusal) {
    res.statusCode = refusal === "method" ? 405 : 403;
    if (refusal === "method") res.setHeader("Allow", "GET, HEAD");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(refusal === "method" ? "Only GET opens this page." : "Only the dev server's own page may open this page.");
    return;
  }
  const html = studioHtml(base);
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  // No page may put the studio in a frame: it holds the app and the chat.
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Length", String(Buffer.byteLength(html)));
  res.end(req.method === "HEAD" ? undefined : html);
}
