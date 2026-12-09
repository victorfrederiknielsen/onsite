// The take message of an ask's take in a real Chrome, with the fake agent.
// The agent writes a take with two options, a choice and a range, each a
// value with a marker comment, and notes it with take_note. No card shows
// on the page: the frame's label opens the ask's chat, where the take's
// message shows its note and options. The test moves both options and sees
// the page change by HMR, sends a refine from the composer, which makes the
// take's next version in the same ask, keeps that version, and reads the
// kept file: the chosen values, and no marker.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, clickLabel, HOST, launch, route, startApp, watchPage } from "./harness.ts";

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

  it("shows the take in the chat, moves both options in the page, refines, and keeps without markers", async () => {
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

    // No card on the page: the label opens the ask's chat, where the take's message shows, open.
    expect(await o(".tcard").count()).toBe(0);
    await clickLabel(o(".flabel"));
    const card = o("[data-take-msg].on");
    await card.waitFor();
    expect(await card.locator(".tmtitle").textContent()).toBe("A louder heading");
    expect(await card.locator("li strong").textContent()).toBe("Bigger");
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
    // The moved options show as chips in the composer, after the refine chip.
    await expect
      .poll(() => o(".composer .chip").allTextContents())
      .toEqual(["Refine · Take 1", "Letter case: Capitals", "Size: 40 px"]);
    // The take's file holds the values, with the markers, and the disk does not.
    const served = app.core.take(take.id)!.files[0]!.after!;
    expect(served).toContain('fontSize: "40px" /* onsite:size */, textTransform: "uppercase" /* onsite:case */');
    expect(readFileSync(join(app.root, FILE), "utf8")).toContain("<h1>New customer</h1>");

    // A refine from the composer: the message names the moved options, goes to the same ask, and builds on the take.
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
    await o("[data-panel] textarea").fill("Make it bolder");
    await o("[data-panel] [data-send]").click();
    const message = "Refine take 1. Letter case: Capitals, Size: 40 px. Make it bolder";
    await expect
      .poll(async () => (await state()).entries.some((e) => e.who === "person" && e.text === message))
      .toBe(true);
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    const refine = app.agent.calls.at(-1)!;
    expect(refine.ask.baseOptions?.map((x) => x.value)).toEqual(["uppercase", 40]);
    // The refine read the take's current values in the file.
    expect(refine.results[0]!.result.text).toContain('fontSize: "40px" /* onsite:size */');
    await expect.poll(() => o("[data-take-msg].on .tmtitle").textContent()).toBe("A bolder heading");
    // The refine is the take's next version, in the same ask: no tabs, and the take bar says v2.
    const after = await state();
    expect(after.asks).toHaveLength(1);
    expect(after.asks[0]!.runs).toHaveLength(2);
    expect(after.takes.at(-1)).toMatchObject({ no: 1, version: 2, line: take.id });
    await expect.poll(() => o("[data-takebar] [data-version]").textContent()).toBe("v2");
    expect(await o("[data-takebar] [data-take-tab]").count()).toBe(0);
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.querySelector("h1")!).fontWeight))
      .toBe("800");

    // Keep the refined take: the disk gets the chosen values without the markers.
    await o("[data-takebar] [data-keep]").click();
    await expect.poll(() => readFileSync(join(app.root, FILE), "utf8")).toContain("fontWeight: 800");
    const kept = readFileSync(join(app.root, FILE), "utf8");
    expect(kept).toContain(
      '<h1 style={{ fontSize: "40px", textTransform: "uppercase", fontWeight: 800 }}>Add a customer</h1>',
    );
    expect(kept).not.toContain("onsite:");
    await expect.poll(h1Style).toEqual(["40px", "uppercase"]);
  });

  it("opens the chat of an ask from its label after a reload", async () => {
    // The kept take's frame is gone; a new ask brings its own label. The chat closes, so the ask goes from the
    // quick chat.
    await o("[data-close]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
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
    // The chat is closed; after a reload, the label opens it on the ask.
    expect(await o(".flabel").getAttribute("aria-expanded")).toBe("false");
    await page.reload();
    await o(".flabel").waitFor();
    await page.waitForTimeout(300);
    expect(await o(".tcard").count()).toBe(0);
    await clickLabel(o(".flabel"));
    await o("[data-take-msg].on").waitFor();
    expect(await o("[data-take-msg].on .tmtitle").textContent()).toBe("A softer hint");
    expect(await o(".flabel").getAttribute("aria-expanded")).toBe("true");
  });
});
