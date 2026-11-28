// No layout impact (AGENTS.md rule 10): the overlay's flash, its pins and
// its Alt view never move or resize the app's elements, and Onsite never
// sets an attribute on them. The test loads the example app in a real
// Chrome, lets a streamed write land and flash, pins an element with
// Alt-click and holds Alt, then compares every stamped element's box and the
// page's scroll size with those after the overlay is removed.
//
// Until the overlay (T-004) lands, its entry is a stub that draws nothing:
// the test then still proves the plugin's side (stamps, the write landing by
// HMR, the flash event) and that no attribute changes on the app.

import type { FlashEvent } from "@onsite/core";
import type { Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, context, events, launch, listen, route, startApp, watchPage } from "./harness.ts";

const measure = () => {
  const els = [...document.querySelectorAll("[data-onsite-src]")].map((e) => {
    const r = e.getBoundingClientRect();
    return [e.getAttribute("data-onsite-src"), r.x, r.y, r.width, r.height];
  });
  const d = document.documentElement;
  return { els, scroll: [d.scrollWidth, d.scrollHeight, d.clientWidth, scrollX, scrollY] };
};

describe.skipIf(!chrome)("the overlay and the app's layout (real Chrome)", () => {
  let app: App;
  let browser: Browser;

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("keeps every stamped element's box and the scroll size with the flash, pins and Alt view on", async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await watchPage(page);
    await page.goto(`${app.url}/#/invoices`);
    await page.waitForFunction(() => document.querySelectorAll("[data-onsite-src]").length > 10);
    await listen(page);
    // From here on, only Onsite acts: forget the app's own start (it sets data-theme).
    await page.evaluate(() => {
      (window as unknown as { __changed: string[] }).__changed = [];
    });

    // A run writes the shown take twice: each write lands by HMR and flashes.
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: { path: "src/pages/Invoices.tsx", old: "<h1>Invoices</h1>", new: "<h1>Invoices due</h1>" },
        },
        { wait: 100 },
        { tool: "src_edit", input: { path: "src/pages/Invoices.tsx", old: "New invoice", new: "New invoice +" } },
      ],
    });
    await route(page, "POST", "ask", { message: "Say what is due", context });
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Invoices due");
    await page.waitForFunction(() => document.querySelector(".page-head button")?.textContent === "New invoice +");
    await expect.poll(async () => (await events<FlashEvent>(page, "onsite:flash")).length).toBeGreaterThanOrEqual(2);
    const flashes = await events<FlashEvent>(page, "onsite:flash");
    expect(flashes[0]?.marks.stamps).toContain("src/pages/Invoices.tsx:11:9");

    // Pin an element with Alt-click, then hold Alt for the Alt view.
    await page.click("h1", { modifiers: ["Alt"] });
    await page.keyboard.down("Alt");
    await route(page, "GET", "marks");
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const on = await page.evaluate(measure);

    // Remove the overlay: every element outside the app's root that is not a script.
    const removed = await page.evaluate(() => {
      const extra = [...document.body.children, ...document.documentElement.children].filter(
        (e) => e.id !== "root" && !["SCRIPT", "STYLE", "LINK", "HEAD", "BODY"].includes(e.tagName),
      );
      for (const e of extra) e.remove();
      return extra.length;
    });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const off = await page.evaluate(measure);
    await page.keyboard.up("Alt");

    expect(on.els.length).toBeGreaterThan(50);
    expect(on).toEqual(off);
    expect(await page.evaluate(() => (window as unknown as { __changed: string[] }).__changed)).toEqual([]);
    // The stub overlay draws nothing; the real one adds one host (T-004).
    expect(removed).toBeLessThanOrEqual(1);
  });
});
