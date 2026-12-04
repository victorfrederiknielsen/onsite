// No layout impact (AGENTS.md rule 10): the overlay's flash, its pins and
// its Alt view never move or resize the app's elements, and Onsite never
// sets an attribute on them. The test loads the example app with the real
// overlay in a real Chrome. It pins an element with Alt-click (the quick
// chat opens), lets a streamed write land and flash, holds Alt and opens a
// version menu. It compares every stamped element's box and the page's
// scroll size, with the flash on and with the Alt view on, to those after
// the overlay's host is removed. A second test checks that the hold-Alt
// labels of three groups that start in one card never overlap each other
// or the elements they name.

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
    // The last write's flash: measure while its boxes show. The ask's frame holds both writes, so it pulses.
    await page.locator(`${HOST} [data-flash], ${HOST} [data-pulse]`).first().waitFor();
    const flash = await page.evaluate(measure);
    const flashes = await events<FlashEvent>(page, "onsite:flash");
    expect(flashes[0]?.marks.stamps).toContain("src/pages/Invoices.tsx:12:9");
    await expect.poll(async () => (await route<{ running: string[] }>(page, "GET", "state")).running.length).toBe(0);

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

  it("keeps the hold-Alt labels of three groups that start in one card apart and off their elements", async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await watchPage(page);
    await page.goto(`${app.url}/#/projects`);
    await page.waitForSelector(".cards .budget-amounts");
    await page.locator(HOST).waitFor({ state: "attached" });

    // Three groups of takes, as in a real run: two on the budget block, one on its amounts.
    // Each stamp marks that element in every card, so each group starts in the first card.
    const stamp = (sel: string) => page.locator(sel).first().getAttribute("data-onsite-src");
    const budget = await stamp(".cards .budget");
    const amounts = await stamp(".cards .budget-amounts");
    expect(budget && amounts).toBeTruthy();
    const marks = {
      shown: "",
      groups: [
        { takes: ["r1-1"], stamps: [budget], selectors: [] },
        { takes: ["r2-1", "r2-2"], stamps: [], selectors: [".budget"] },
        { takes: ["r1-1", "r2-1", "r2-2"], stamps: [amounts], selectors: [] },
      ],
    };
    await page.route("**/__onsite/marks*", (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(marks) }),
    );

    await page.keyboard.down("Alt");
    await expect.poll(() => page.locator(`${HOST} .altlabel:visible`).count()).toBe(3);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const seen = await page.evaluate((h) => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      const labels = [...document.querySelector(h)!.shadowRoot!.querySelectorAll(".altlabel")].map(box);
      // The first element on screen of each group, in the groups' order.
      const first = (sel: string) => box(document.querySelector(`.cards ${sel}`)!);
      return { labels, anchors: [first(".budget"), first(".budget"), first(".budget-amounts")] };
    }, HOST);
    await page.keyboard.up("Alt");
    await page.close();

    type R = { left: number; top: number; right: number; bottom: number };
    const hit = (a: R, b: R) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const { labels, anchors } = seen;
    expect(labels).toHaveLength(3);
    // No two labels overlap.
    for (const [i, a] of labels.entries()) for (const b of labels.slice(i + 1)) expect(hit(a, b)).toBe(false);
    // No label covers the element it names: each sits outside its outline.
    for (const [i, a] of labels.entries()) expect(hit(a, anchors[i]!)).toBe(false);
  });
});
