// The frame of an ask in a real Chrome, with the fake agent: the
// selected element carries a frame and a label while the run works and
// after it, the frame, its label and the card never move the app's
// elements, and the card switches the shown take and keeps one.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, clickLabel, HOST, launch, route, startApp, watchPage } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

/** Every stamped element's box and the page's scroll size. */
const measure = () => {
  const els = [...document.querySelectorAll("[data-onsite-src]")].map((e) => {
    const r = e.getBoundingClientRect();
    return [e.getAttribute("data-onsite-src"), r.x, r.y, r.width, r.height];
  });
  const d = document.documentElement;
  return { els, scroll: [d.scrollWidth, d.scrollHeight, d.clientWidth, scrollX, scrollY] };
};

describe.skipIf(!chrome)("the frame of an ask (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const h1 = (text: string) => page.waitForFunction((t) => document.querySelector("h1")?.textContent === t, text);
  const disk = () => readFileSync(join(app.root, FILE), "utf8");
  const state = () => route<ThreadState>(page, "GET", "state");
  /** A control of the take bar by its name: "Take 1" finds the tab named "Take 1 · a short heading". */
  const seg = (name: string) => o("[data-takebar]").getByRole("button", { name: new RegExp(`^${name}( · |$)`) });
  /** The layout with the overlay on, and again with its host hidden: they must match. */
  const sameLayout = async () => {
    const on = await page.evaluate(measure);
    const off = await page.evaluate((h) => {
      const host = document.querySelector<HTMLElement>(h)!;
      host.style.display = "none";
      return new Promise<unknown>((ok) =>
        requestAnimationFrame(() => {
          const r = (window as unknown as { __measure: () => unknown }).__measure();
          host.style.display = "block";
          ok(r);
        }),
      );
    }, HOST);
    expect(on).toEqual(off);
  };

  beforeAll(async () => {
    // One run at a time: these tests send a second ask while the first works, and it waits.
    app = await startApp({ runsAtOnce: 1 });
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await watchPage(page);
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
    await page.evaluate(`window.__measure = ${measure.toString()}`);
    await page.evaluate(() => {
      (window as unknown as { __changed: string[] }).__changed = [];
    });
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("frames the selection while the run works and after it, and never moves the app", async () => {
    app.script({
      steps: [
        { text: "Two ideas for the heading." },
        { wait: 900 },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take one</h1>", take: 1 } },
        { wait: 600 },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take two</h1>", take: 2 } },
        { wait: 300 },
      ],
      reply: "Take 1: a short heading\nTake 2: another short heading",
    });
    // Alt-click opens the quick chat beside the heading; the ask goes from there.
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick]").waitFor();
    // The takes button steps 1, 2, 3.
    await o("[data-quick] [data-takes]").click();
    await expect.poll(() => o("[data-quick] [data-takes]").getAttribute("data-n")).toBe("2");
    await o("textarea").fill("Two ideas for the heading");
    await o("[data-send]").click();

    // While the run works: a moving frame on the heading and its working label. A click on the label opens the
    // ask's chat, where the planned takes show, and the run's one line says what it does. No card on the page.
    await o(".box.frame.working").first().waitFor();
    await expect.poll(() => o(".flabel").getAttribute("data-state")).toBe("working");
    await clickLabel(o(".flabel"));
    await o("[data-take-msg]").first().waitFor();
    await o("[data-now]").waitFor();
    expect(await o(".tcard").count()).toBe(0);
    await sameLayout();

    // After the run: a still frame, the filled label, and the take bar on Take 1.
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    await expect.poll(() => o(".flabel").getAttribute("data-state")).toBe("ready");
    await h1("Take one");
    // React set attributes on the new form that the update rendered: from here on, only Onsite acts.
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      (window as unknown as { __changed: string[] }).__changed = [];
    });
    expect(await o(".box.frame.working").count()).toBe(0);
    expect(await seg("Take 1").getAttribute("aria-pressed")).toBe("true");
    // Only the selected heading is framed: the elements the take changed inside it are not outlined.
    expect(await o(".box.frame").count()).toBe(1);
    // The label is a tab on the frame's top-left corner: its left edge on the outline's left edge, its bottom on
    // the outline's top edge, with no gap and no overlap.
    const frame = (await o(".box.frame").boundingBox())!;
    const label = (await o(".flabel").boundingBox())!;
    expect(Math.abs(label.x - frame.x)).toBeLessThan(0.5);
    expect(Math.abs(label.y + label.height - frame.y)).toBeLessThan(0.5);
    expect(await o(".flabel").getAttribute("data-side")).toBe("above");
    const radius = await o(".flabel").evaluate((el) => getComputedStyle(el).borderRadius);
    expect(radius).toBe("6px 6px 0px 0px");
    await sameLayout();
    expect(await page.evaluate(() => (window as unknown as { __changed: string[] }).__changed)).toEqual([]);
  });

  it("switches the take from the take bar, follows the heading, and keeps a take", async () => {
    await seg("Original").click();
    await h1("New customer");
    await seg("Take 2").click();
    await h1("Take two");
    // The frame finds the heading again after each update.
    await expect.poll(() => o(".box.frame").count()).toBeGreaterThan(0);
    await seg("Keep take 2").click();
    await expect.poll(disk).toContain("<h1>Take two</h1>");
    await expect.poll(() => o("[data-takebar]").count()).toBe(0);
    await expect.poll(() => o(".box.frame").count()).toBe(0);
    await expect.poll(() => o(".flabel").count()).toBe(0);
    // The label opened the chat: close it, so the next ask goes from the quick chat.
    await o("[data-close]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
  });

  it("queues a second ask while a run works, frames it as waiting, and runs it next", async () => {
    const lead = "Add a customer to send them invoices. You can change these details later.";
    // The fake agent reads its script when a run starts: the first run gets the first script.
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>Take two</h1>", new: "<h1>Queued one</h1>" } },
        // Long enough that the second ask goes while this run still works, also on a busy machine.
        { wait: 4000 },
      ],
      reply: "Done.",
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick] textarea").fill("Change the heading");
    await o("[data-quick] [data-send]").click();
    // The run reads its script a moment after it starts: its first edit proves it read this one.
    await h1("Queued one");
    app.script({
      steps: [{ tool: "src_edit", input: { path: FILE, old: lead, new: "Queued two." } }],
      reply: "Done.",
    });
    // The second ask, from the quick chat on the lead paragraph, waits its turn. The first ask's card covers
    // the paragraph's middle: click its start.
    await page.click("p.lead", { modifiers: ["Alt"], position: { x: 8, y: 8 } });
    await o("[data-quick] textarea").fill("Shorter lead");
    // The overlay learns that a run works from its state stream: wait for it.
    await expect.poll(() => o("[data-quick] [data-send]").getAttribute("aria-label")).toBe("Queue");
    await o("[data-quick] [data-send]").click();
    // The waiting ask's label has a dashed border, and its frame is faint and dashed.
    await o('.flabel[data-state="queued"]').waitFor();
    expect(await o('.flabel[data-state="queued"]').getAttribute("title")).toContain("waits its turn");
    await o(".box.frame.queued").waitFor();
    await sameLayout();
    // The first run ends, and the second starts and writes on its own.
    await page.waitForFunction(() => document.querySelector("p.lead")?.textContent === "Queued two.", null, {
      timeout: 15_000,
    });
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    expect((await state()).queue).toBeUndefined();
    await expect.poll(() => o('.flabel[data-state="queued"]').count()).toBe(0);
    expect(disk()).toContain("<h1>Take two</h1>");
  });

  it("hides all of Onsite but the faded dock with ⌥H, never moves the app, and shows it all again", async () => {
    // The asks of the last test still show their frames and labels.
    await expect.poll(() => o(".flabel").count()).toBeGreaterThan(0);
    const before = await page.evaluate(measure);
    await page.evaluate(() => {
      (window as unknown as { __changed: string[] }).__changed = [];
    });
    const hidden = () => page.evaluate((h) => document.querySelector(h)!.hasAttribute("data-hide-all"), HOST);
    /** The parts of Onsite that show on the page, but the dock, what is in it, and the empty layers that hold it. */
    const showing = () =>
      page.evaluate((h) => {
        const root = document.querySelector(h)!.shadowRoot!;
        const dock = (el: Element) => el.closest("[data-dock]") !== null || el.querySelector("[data-dock]") !== null;
        return [...root.querySelectorAll<HTMLElement>("*")]
          .filter((el) => !dock(el) && el.checkVisibility() && el.getBoundingClientRect().width > 0)
          .map((el) => el.className);
      }, HOST);
    expect((await showing()).length).toBeGreaterThan(0);
    await page.keyboard.press("Alt+KeyH");
    await expect.poll(hidden).toBe(true);
    expect(await showing()).toEqual([]);
    // The dock stays, faded.
    expect(await o("[data-dock]").evaluate((el) => getComputedStyle(el).opacity)).toBe("0.4");
    // The page's layout and the app's attributes are what they were.
    expect(await page.evaluate(measure)).toEqual(before);
    expect(await page.evaluate(() => (window as unknown as { __changed: string[] }).__changed)).toEqual([]);
    // A click on the faded dock shows Onsite again: the frames and their labels come back.
    await o("[data-dock]").click();
    await expect.poll(hidden).toBe(false);
    await o(".flabel").first().waitFor();
    expect(await page.evaluate(measure)).toEqual(before);
  });
});
