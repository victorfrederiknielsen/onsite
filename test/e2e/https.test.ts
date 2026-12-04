// The routes and the stream over HTTPS and HTTP/2, with a self-signed
// certificate (@vitejs/plugin-basic-ssl). Over HTTP/2 the browser names the
// host in the :authority header, not Host; the same-origin check must
// accept it. Real Chrome, offline.

import { connect } from "node:http2";
import type { FlashEvent, ThreadState } from "@onsite/core";
import basicSsl from "@vitejs/plugin-basic-ssl";
import type { Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, context, events, launch, listen, route, startApp, watchPage } from "./harness.ts";

/** One HTTP/2 request from Node, with the headers given. */
function h2(url: string, path: string, headers: Record<string, string>, body?: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const client = connect(url, { rejectUnauthorized: false });
    client.on("error", reject);
    const req = client.request({ ":path": path, ...headers });
    let text = "";
    let status = 0;
    req.on("response", (h) => {
      status = Number(h[":status"]);
    });
    req.setEncoding("utf8");
    req.on("data", (c: string) => {
      text += c;
    });
    req.on("end", () => {
      client.close();
      resolve({ status, body: text });
    });
    req.end(body);
  });
}

describe.skipIf(!chrome)("Onsite over HTTPS and HTTP/2 (real Chrome)", () => {
  let app: App;
  let browser: Browser;

  beforeAll(async () => {
    app = await startApp({ https: true, plugins: [basicSsl()] });
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("answers the routes and streams the events to the page", async () => {
    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    await watchPage(page);
    await page.goto(`${app.url}/#/invoices`);
    await page.waitForFunction(() => document.querySelectorAll("[data-onsite-src]").length > 10);
    expect(
      await page.evaluate(
        () => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).nextHopProtocol,
      ),
    ).toBe("h2");
    await listen(page);

    const state = await route<ThreadState>(page, "GET", "state");
    expect(state.running.length).toBe(0);
    app.script({
      steps: [
        { text: "Over HTTP/2." },
        {
          tool: "src_edit",
          input: { path: "src/pages/Invoices.tsx", old: "<h1>Invoices</h1>", new: "<h1>Secure invoices</h1>" },
        },
      ],
    });
    await route(page, "POST", "ask", { message: "Rename", context });
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Secure invoices");
    await expect.poll(async () => (await events<FlashEvent>(page, "onsite:flash")).length).toBe(1);
    expect((await events<{ text: string }>(page, "onsite:text")).at(-1)?.text).toBe("Over HTTP/2.");
    expect((await events(page, "onsite:state")).length).toBeGreaterThan(0);
  });

  it("accepts the HTTP/2 :authority header and refuses a foreign origin", async () => {
    const authority = new URL(app.url).host;
    const ok = await h2(
      app.url,
      "/__onsite/prefs",
      {
        ":method": "POST",
        origin: app.url,
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      JSON.stringify({ scheme: "dark" }),
    );
    expect(ok).toEqual({ status: 200, body: JSON.stringify({ scheme: "dark" }) });
    const foreign = await h2(
      app.url,
      "/__onsite/prefs",
      {
        ":method": "POST",
        origin: `https://evil.example:${authority.split(":")[1]}`,
        "content-type": "application/json",
      },
      JSON.stringify({ scheme: "light" }),
    );
    expect(foreign.status).toBe(403);
    expect(JSON.parse(foreign.body).error.code).toBe("bad_origin");
  });
});
