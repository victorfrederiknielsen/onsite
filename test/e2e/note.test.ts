// The note of a take (T-024) in a real Chrome, with the fake agent: the
// agent writes a take and leaves a note with take_note; the frame shows a
// speech-bubble pin, and a click opens a card with the note as text. The
// pin never moves the app's elements and sets nothing on them.

import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp, watchPage } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";
const NOTE = "A friendlier heading in src/pages/Customers.tsx, so people know at once what this page is for.";
const SHOWN = "A friendlier heading in Customers.tsx, so people know at once what this page is for.";

describe.skipIf(!chrome)("the note of a take (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  const changed = () => page.evaluate(() => (window as unknown as { __changed: string[] }).__changed);

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await watchPage(page);
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("shows the take's note as a bubble on its frame, and its card as text", async () => {
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
        { tool: "take_note", input: { title: "Friendlier heading", why: NOTE, points: ["New heading", "Same form"] } },
      ],
      reply: "Made the heading friendlier.",
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick] textarea").fill("A friendlier heading");
    await o("[data-quick] [data-send]").click();
    await expect.poll(async () => (await state()).running, { timeout: 10_000 }).toBe("");
    expect((await state()).takes.map((t) => t.note)).toEqual([SHOWN]);
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Add a customer");
    await o(".framebar").waitFor();
    // React set attributes on the new heading that the update rendered: from here on, only Onsite acts.
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      (window as unknown as { __changed: string[] }).__changed = [];
    });

    const pin = o(".notepin");
    await pin.waitFor();
    expect(await pin.getAttribute("aria-label")).toBe("Note on Take 1");
    // The pin sits on the heading's frame, inside the viewport, and off the bar.
    const box = (await pin.boundingBox())!;
    const bar = (await o(".framebar").boundingBox())!;
    const h1 = (await page.locator("h1").boundingBox())!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 860).toBe(true);
    const overlap = (a: typeof box, b: typeof box) =>
      a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
    expect(overlap(box, bar)).toBe(false);
    // Its centre is on a corner of the frame, which is the heading's box with 4 px around it.
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const xs = [h1.x - 4, h1.x + h1.width + 4];
    const ys = [h1.y - 4, h1.y + h1.height + 4];
    expect(xs.some((x) => Math.abs(cx - x) <= 1) && ys.some((y) => Math.abs(cy - y) <= 1)).toBe(true);

    await pin.click();
    await o(".notecard").waitFor();
    expect(await o(".notecard .notehead").textContent()).toBe("Take 1");
    expect(await o(".notecard .text").textContent()).toBe(SHOWN);
    // The card is the overlay's own: the app's elements got no attribute.
    expect(await changed()).toEqual([]);
    await pin.click();
    await expect.poll(() => o(".notecard").count()).toBe(0);
  });

  it("keeps the note after a reload", async () => {
    await page.reload();
    await o("[data-dock]").waitFor();
    await o(".notepin").waitFor();
    await o(".notepin").click();
    expect(await o(".notecard .text").textContent()).toBe(SHOWN);
  });
});
