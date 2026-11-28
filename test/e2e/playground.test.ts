// The playground route (examples/react-app/playground.ts): only the app's
// own page may reset the playground. A real Vite dev server, no Chrome, and
// a fake reset, so no file changes.

import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { playground, RESET_PATH, sameOrigin } from "../../examples/react-app/playground.ts";

describe("the playground route's origin check", () => {
  const host = "127.0.0.1:5199";

  it("accepts a same-origin POST over http and https", () => {
    expect(sameOrigin({ method: "POST", headers: { host, origin: `http://${host}` } })).toBe(true);
    expect(
      sameOrigin({ method: "POST", headers: { host, origin: `https://${host}`, "sec-fetch-site": "same-origin" } }),
    ).toBe(true);
  });

  it("reads the host from HTTP/2's :authority", () => {
    expect(sameOrigin({ method: "POST", headers: { ":authority": host, origin: `https://${host}` } })).toBe(true);
  });

  it("refuses another origin, another port, a cross-site fetch, and a POST with no Origin", () => {
    expect(sameOrigin({ method: "POST", headers: { host, origin: "http://evil.example" } })).toBe(false);
    expect(sameOrigin({ method: "POST", headers: { host, origin: "http://127.0.0.1:3000" } })).toBe(false);
    expect(
      sameOrigin({ method: "POST", headers: { host, origin: `http://${host}`, "sec-fetch-site": "cross-site" } }),
    ).toBe(false);
    expect(
      sameOrigin({ method: "POST", headers: { host, origin: `http://${host}`, "sec-fetch-site": "same-site" } }),
    ).toBe(false);
    expect(sameOrigin({ method: "POST", headers: { host } })).toBe(false);
    expect(sameOrigin({ method: "POST", headers: { origin: `http://${host}` } })).toBe(false);
  });
});

describe("the playground route on a dev server", () => {
  let server: ViteDevServer;
  let port = 0;
  let resets = 0;
  let restarts = 0;

  /** Sends a request with exactly these headers (fetch would add or drop some). */
  const send = (method: string, headers: Record<string, string>) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, path: RESET_PATH, method, headers }, (res) => {
        let body = "";
        res.on("data", (c: Buffer) => {
          body += c.toString();
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      });
      req.on("error", reject);
      req.end();
    });

  beforeAll(async () => {
    server = await createServer({
      configFile: false,
      logLevel: "silent",
      root: import.meta.dirname,
      plugins: [
        playground({
          reset: () => {
            resets++;
            return { restored: ["src/App.tsx"], deleted: [], onsite: true };
          },
        }),
      ],
      server: { host: "127.0.0.1", port: 0 },
    });
    // The route restarts the server after a reset; count it instead.
    server.restart = async () => {
      restarts++;
    };
    await server.listen();
    port = (server.httpServer!.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await server?.close();
  });

  it("refuses requests that are not a same-origin POST, and resets nothing", async () => {
    const own = `http://127.0.0.1:${port}`;
    expect((await send("GET", { origin: own })).status).toBe(405);
    expect((await send("POST", {})).status).toBe(403);
    expect((await send("POST", { origin: "http://evil.example" })).status).toBe(403);
    expect((await send("POST", { origin: own, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(resets).toBe(0);
    expect(restarts).toBe(0);
  });

  it("resets and then restarts the dev server on a same-origin POST", async () => {
    const res = await send("POST", { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body).reset).toEqual([
      "restored src/App.tsx",
      "deleted .onsite/ (Onsite's log, takes and comments)",
    ]);
    expect(resets).toBe(1);
    await expect.poll(() => restarts).toBe(1);
  });
});
