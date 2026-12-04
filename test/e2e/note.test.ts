// The card of an ask's take in a real Chrome, with the fake agent.
// The agent writes a take with two options, a choice and a range, each a
// value with a marker comment, and notes it with take_note. The new ask is
// selected, so its card opens outside the frame. The test moves both
// options and sees the page change by HMR, sends a refine from the card,
// which makes the take's next version in the same ask, keeps that version,
// and reads the kept file: the chosen values, and no marker.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp, watchPage } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";
const H1 =
  '<h1 style={{ fontSize: "28px" /* onsite:size */, textTransform: "none" /* onsite:case */ }}>Add a customer</h1>';
const NOTE = {
  title: "A louder heading",
  why: "A bigger heading in src/pages/Customers.tsx, so people know at once what this page is for.",
  points: ["**Bigger** heading", "Letter case to try"],
};
const OPTIONS = [
  {
    id: "case",
    label: "Letter case",
    kind: "choice",
    values: [
      { value: "none", label: "As written" },
      { value: "uppercase", label: "Capitals" },
    ],
    default: "none",
  },
  { id: "size", label: "Size", kind: "range", min: 20, max: 48, step: 2, unit: "px", default: 28 },
];

describe.skipIf(!chrome)("the card of a take's note (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  const changed = () => page.evaluate(() => (window as unknown as { __changed: string[] }).__changed);
  const h1Style = () =>
    page.evaluate(() => {
      const s = getComputedStyle(document.querySelector("h1")!);
      return [s.fontSize, s.textTransform];
    });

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

  it("opens the card outside the frame, moves both options in the page, refines, and keeps without markers", async () => {
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: H1 } },
        { tool: "take_note", input: { ...NOTE, options: OPTIONS } },
      ],
      reply: "Made the heading louder.",
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick] textarea").fill("A louder heading");
    await o("[data-quick] [data-send]").click();
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    const take = (await state()).takes[0]!;
    expect(take.card?.why).toBe("A bigger heading in Customers.tsx, so people know at once what this page is for.");
    expect(take.options?.map((x) => [x.id, x.path, x.value])).toEqual([
      ["case", FILE, "none"],
      ["size", FILE, 28],
    ]);
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Add a customer");
    expect(await h1Style()).toEqual(["28px", "none"]);
    // React set attributes on the new heading that the update rendered: from here on, only Onsite acts.
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      (window as unknown as { __changed: string[] }).__changed = [];
    });

    // The card opens for the new ask, outside the frame, clear of its label, inside the viewport.
    const card = o(".tcard");
    await card.waitFor();
    expect(await card.locator("h3").textContent()).toBe("A louder heading");
    expect(await card.locator("li strong").textContent()).toBe("Bigger");
    const box = (await card.boundingBox())!;
    const label = (await o(".flabel").boundingBox())!;
    const h1 = (await page.locator("h1").boundingBox())!;
    const frame = { x: h1.x - 4, y: h1.y - 4, width: h1.width + 8, height: h1.height + 8 };
    const overlap = (a: typeof box, b: typeof box) =>
      a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
    expect(Math.round(box.width)).toBe(320);
    expect(overlap(box, frame)).toBe(false);
    expect(overlap(box, label)).toBe(false);
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 860).toBe(true);
    expect(await card.getAttribute("data-side")).toBe("right");
    expect(await changed()).toEqual([]);

    // The choice: the page changes by HMR, with no agent call.
    const calls = app.agent.calls.length;
    await card.locator('[data-value="uppercase"]').click();
    await expect.poll(h1Style).toEqual(["28px", "uppercase"]);
    // The range: the value shows at once, and the page follows when the person lets go.
    await card.locator('input[data-option="size"]').fill("40");
    await expect.poll(h1Style).toEqual(["40px", "uppercase"]);
    expect(await card.locator('[data-op="size"] output').textContent()).toBe("40 px");
    expect(app.agent.calls.length).toBe(calls);
    expect(await card.locator(".tchip").allTextContents()).toEqual(["Letter case: Capitals", "Size: 40 px"]);
    // The take's file holds the values, with the markers, and the disk does not.
    const served = app.core.take(take.id)!.files[0]!.after!;
    expect(served).toContain('fontSize: "40px" /* onsite:size */, textTransform: "uppercase" /* onsite:case */');
    expect(readFileSync(join(app.root, FILE), "utf8")).toContain("<h1>New customer</h1>");

    // A refine from the card: the message names the moved options, goes to the same ask, and builds on the take.
    app.script({
      steps: [
        { tool: "src_read", input: { path: FILE } },
        {
          tool: "src_edit",
          input: {
            path: FILE,
            old: 'textTransform: "uppercase" /* onsite:case */ }}',
            new: 'textTransform: "uppercase" /* onsite:case */, fontWeight: 800 }}',
          },
        },
        {
          tool: "take_note",
          input: {
            ...NOTE,
            title: "A bolder heading",
            options: [
              { ...OPTIONS[0], default: "uppercase" },
              { ...OPTIONS[1], default: 40 },
            ],
          },
        },
      ],
      reply: "Made it bolder.",
    });
    await card.locator("[data-card-refine]").fill("Make it bolder");
    await card.locator("[data-card-send]").click();
    const message = "Refine take 1. Letter case: Capitals, Size: 40 px. Make it bolder";
    await expect
      .poll(async () => (await state()).entries.some((e) => e.who === "person" && e.text === message))
      .toBe(true);
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    const refine = app.agent.calls.at(-1)!;
    expect(refine.ask.baseOptions?.map((x) => x.value)).toEqual(["uppercase", 40]);
    // The refine read the take's current values in the file.
    expect(refine.results[0]!.result.text).toContain('fontSize: "40px" /* onsite:size */');
    await expect.poll(() => o(".tcard h3").textContent()).toBe("A bolder heading");
    // The refine is the take's next version, in the same ask: no tabs, and the card says v2.
    const after = await state();
    expect(after.asks).toHaveLength(1);
    expect(after.asks[0]!.runs).toHaveLength(2);
    expect(after.takes.at(-1)).toMatchObject({ no: 1, version: 2, line: take.id });
    await expect.poll(() => o(".tcard [data-version]").textContent()).toBe("v2");
    expect(await o(".tcard [data-take-tab]").count()).toBe(0);
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.querySelector("h1")!).fontWeight))
      .toBe("800");

    // Keep the refined take: the disk gets the chosen values without the markers.
    await o(".tcard [data-card-keep]").click();
    await expect.poll(() => readFileSync(join(app.root, FILE), "utf8")).toContain("fontWeight: 800");
    const kept = readFileSync(join(app.root, FILE), "utf8");
    expect(kept).toContain(
      '<h1 style={{ fontSize: "40px", textTransform: "uppercase", fontWeight: 800 }}>Add a customer</h1>',
    );
    expect(kept).not.toContain("onsite:");
    await expect.poll(h1Style).toEqual(["40px", "uppercase"]);
  });

  it("closes the card with Escape, keeps it closed after a reload, and its label opens it again", async () => {
    // The kept take's frame is gone; a new ask brings its own card.
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "You can change", new: "You can still change" } },
        {
          tool: "take_note",
          input: {
            title: "A softer hint",
            why: "A softer hint, so the form feels less final.",
            points: ["Softer words", "Same place"],
          },
        },
      ],
      reply: "Softer.",
    });
    await page.click("p.lead", { modifiers: ["Alt"] });
    await o("[data-quick] textarea").fill("A softer hint");
    await o("[data-quick] [data-send]").click();
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    await o(".tcard").waitFor();
    await o(".tcard").focus();
    await page.keyboard.press("Escape");
    await expect.poll(() => o(".tcard").count()).toBe(0);
    expect(await o(".flabel").getAttribute("aria-expanded")).toBe("false");
    // A reload keeps it closed in this tab.
    await page.reload();
    await o(".flabel").waitFor();
    await page.waitForTimeout(300);
    expect(await o(".tcard").count()).toBe(0);
    await o(".flabel").click();
    await o(".tcard").waitFor();
    expect(await o(".tcard h3").textContent()).toBe("A softer hint");
  });
});
