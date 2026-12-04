import { OVERLAY_PATH, STUDIO_ATTR } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { studioHtml, studioRefusal } from "./studio.ts";

const host = "localhost:5199";

describe("studioRefusal", () => {
  it("lets through a navigation from the page's own origin, a typed URL, and a browser with no Fetch Metadata", () => {
    const nav = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
    expect(studioRefusal({ method: "GET", headers: { host, ...nav, "sec-fetch-site": "same-origin" } })).toBe("");
    expect(studioRefusal({ method: "GET", headers: { host, ...nav, "sec-fetch-site": "none" } })).toBe("");
    expect(studioRefusal({ method: "HEAD", headers: { host } })).toBe("");
    // Over HTTPS, Vite serves HTTP/2, which names the host in :authority.
    expect(studioRefusal({ method: "GET", headers: { ":authority": host, "sec-fetch-site": "same-origin" } })).toBe("");
    expect(studioRefusal({ method: "GET", headers: { host, origin: `https://${host}` } })).toBe("");
  });

  it("refuses another site, a foreign origin, a request with no host, and a frame", () => {
    for (const site of ["same-site", "cross-site"]) {
      expect(studioRefusal({ method: "GET", headers: { host, "sec-fetch-site": site } })).toBe("origin");
    }
    expect(studioRefusal({ method: "GET", headers: { host, origin: "http://localhost:3000" } })).toBe("origin");
    expect(studioRefusal({ method: "GET", headers: { host, origin: "null" } })).toBe("origin");
    expect(studioRefusal({ method: "GET", headers: {} })).toBe("origin");
    // Another page, even of the same origin, cannot put the studio in a frame.
    for (const dest of ["iframe", "frame", "embed", "object"]) {
      expect(
        studioRefusal({ method: "GET", headers: { host, "sec-fetch-site": "same-origin", "sec-fetch-dest": dest } }),
      ).toBe("origin");
    }
  });

  it("refuses any method but GET and HEAD", () => {
    for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
      expect(studioRefusal({ method, headers: { host, origin: `http://${host}` } })).toBe("method");
    }
  });
});

describe("studioHtml", () => {
  it("loads the overlay script at Vite's base, and marks the page as the studio", () => {
    const html = studioHtml("/");
    expect(html).toContain(`<script type="module" src="${OVERLAY_PATH}"></script>`);
    expect(html).toContain(`<html lang="en" ${STUDIO_ATTR}="">`);
    expect(studioHtml("/app/")).toContain('src="/app/__onsite/overlay.js"');
  });
});
