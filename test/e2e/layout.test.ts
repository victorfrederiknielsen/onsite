// No layout impact (AGENTS.md rule 10): the overlay's flash, its pins and
// its Alt view never move or resize the app's elements, and Onsite never
// sets an attribute on them. The test loads the example app with the real
// overlay in a real Chrome. It pins an element with Alt-click (the quick
// chat opens), lets a streamed write land and flash, holds Alt and opens a
// version menu. It compares every stamped element's box and the page's
// scroll size, with the flash on and with the Alt view on, to those after
// the overlay's host is removed.

import type { FlashEvent } from "@onsite/core";
import type { Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, context, events, HOST, launch, listen, route, startApp, watchPage } from "./harness.ts";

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

    const host = page.locator(HOST);
    await host.waitFor({ state: "attached" });
    const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

    // Pin an element with Alt-click: the quick chat opens beside a pin box on the heading.
    await page.click("h1", { modifiers: ["Alt"] });
    await page.locator(`${HOST} [data-quick]`).waitFor();
    await page.locator(`${HOST} .box.pinned`).first().waitFor();

    // A run writes the shown take twice: each write lands by HMR and flashes.
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: { path: "src/pages/Invoices.tsx", old: "<h1>Invoices</h1>", new: "<h1>Invoices due</h1>" },
        },
        { wait: 300 },
        { tool: "src_edit", input: { path: "src/pages/Invoices.tsx", old: "New invoice", new: "New invoice +" } },
      ],
    });
    await route(page, "POST", "ask", { message: "Say what is due", context });
    await page.waitForFunction(() => document.querySelector(".page-head button")?.textContent === "New invoice +");
    // The last write's flash: measure while its boxes show.
    await page.locator(`${HOST} [data-flash]`).first().waitFor();
    const flash = await page.evaluate(measure);
    const flashes = await events<FlashEvent>(page, "onsite:flash");
    expect(flashes[0]?.marks.stamps).toContain("src/pages/Invoices.tsx:12:9");
    await expect.poll(async () => (await route<{ running: string }>(page, "GET", "state")).running).toBe("");

    // Hold Alt: outlines and a label per group of takes; open the label's version menu.
    await page.keyboard.down("Alt");
    const label = page.locator(`${HOST} .altlabel`).first();
    await label.waitFor();
    await label.click({ modifiers: ["Alt"] });
    await page.locator(`${HOST} .page .menu`).waitFor();
    await frames();
    const alt = await page.evaluate(measure);
    const drawn = await page.evaluate(
      (h) => document.querySelector(h)!.shadowRoot!.querySelectorAll(".box.alt, .box.pinned, [data-quick]").length,
      HOST,
    );
    await page.keyboard.up("Alt");

    // Remove the overlay's host.
    expect(await page.evaluate((h) => document.querySelectorAll(h).length, HOST)).toBe(1);
    await page.evaluate((h) => document.querySelector(h)!.remove(), HOST);
    await frames();
    const off = await page.evaluate(measure);

    expect(drawn).toBeGreaterThanOrEqual(3);
    expect(flash.els.length).toBeGreaterThan(50);
    expect(flash).toEqual(off);
    expect(alt).toEqual(off);
    expect(await page.evaluate(() => (window as unknown as { __changed: string[] }).__changed)).toEqual([]);
  });
});
