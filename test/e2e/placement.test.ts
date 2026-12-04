// Placement that holds in a real Chrome, with the fake agent. The
// page records, on every frame, where the layer puts each frame's label
// and the card: their style left and top, which the entrance animations
// do not touch, and the card's side. The tests change the page around
// them, such as an option that widens the element, a second ask, and the
// panel that opens and closes, and check that they stay put.

import type { FakeAgent, Script } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, settled, startApp } from "./harness.ts";

const FORM = "src/components/CustomerForm.tsx";
const PAGE = "src/pages/Customers.tsx";
const NOTE = { title: "A note", why: "A sentence on why this take helps the page.", points: ["**One** point", "Two"] };

type Box = { left: number; top: number; width: number; height: number };

/** Waits until the fake agent waits at a gate. It runs in this process, so this polls it. */
async function atGate(agent: FakeAgent, gate: string) {
  for (let t = 0; t < 10_000 && !agent.waitsAt(gate); t += 10) await new Promise((r) => setTimeout(r, 10));
  if (!agent.waitsAt(gate)) throw new Error(`the agent never reached ${gate}`);
}

/**
 * Starts the record in the page: on each frame, for each label and card,
 * "left,top,width side" as the layer set it, or "hidden".
 */
function record(host: string) {
  const w = window as unknown as { __at: Array<Record<string, string>>; __stop: boolean };
  w.__at = [];
  w.__stop = false;
  const root = document.querySelector(host)!.shadowRoot!;
  const tick = () => {
    if (w.__stop) return;
    const row: Record<string, string> = {};
    for (const el of root.querySelectorAll<HTMLElement>(".flabel, .tcard")) {
      const ask = el.dataset.flabel ?? el.dataset.tcard ?? "";
      const at = `${el.style.left},${el.style.top},${el.style.width} ${el.dataset.side ?? ""}`;
      row[`${el.classList[0]}:${ask}`] = el.hidden ? "hidden" : at;
    }
    w.__at.push(row);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Stops the record and returns, for each key, the values it took in turn, once each time it changed. */
async function recorded(page: Page): Promise<Record<string, string[]>> {
  const rows = await page.evaluate(() => {
    const w = window as unknown as { __at: Array<Record<string, string>>; __stop: boolean };
    w.__stop = true;
    return w.__at;
  });
  const out: Record<string, string[]> = {};
  for (const row of rows) {
    for (const [k, v] of Object.entries(row)) {
      const seen = out[k] ?? [];
      if (seen.at(-1) !== v) seen.push(v);
      out[k] = seen;
    }
  }
  return out;
}

/** The values of one kind of part, such as "tcard", whatever its ask. */
const only = (at: Record<string, string[]>, kind: string) =>
  Object.entries(at)
    .filter(([k]) => k.startsWith(`${kind}:`))
    .flatMap(([, v]) => v);

/**
 * The places that are more than 1 px from the first, or on another side.
 * An element that settles by a fraction of a pixel moves its drawings with
 * it; that is no jump.
 */
function moves(values: string[]): string[] {
  const parse = (v: string) => {
    const [at = "", side = ""] = v.split(" ");
    return { xy: at.split(",").map((n) => Number.parseFloat(n) || 0), side };
  };
  const first = parse(values[0] ?? "");
  return values.filter((v) => {
    const p = parse(v);
    return p.side !== first.side || p.xy.some((n, i) => Math.abs(n - (first.xy[i] ?? 0)) > 1);
  });
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

describe.skipIf(!chrome)("placement that holds (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const box = async (l: Locator): Promise<Box> => {
    const b = (await l.boundingBox())!;
    return { left: b.x, top: b.y, width: b.width, height: b.height };
  };

  /** Waits until no run works and no ask waits, so the app can close. */
  const idle = () =>
    expect
      .poll(
        async () => {
          const s = await route<ThreadState>(page, "GET", "state");
          return s.running.join(" ") || (s.queue ?? []).join(" ");
        },
        { timeout: 10_000 },
      )
      .toBe("");

  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
  });
  afterEach(async () => {
    await page?.close();
    await app?.close();
  });

  /** Starts a new app and opens a page on it. */
  async function open(hash: string, viewport: { width: number; height: number }, scroll = 0) {
    // One run at a time: these tests send a second ask while the first works, and it waits.
    app = await startApp({ runsAtOnce: 1 });
    page = await browser.newPage({ viewport });
    await page.goto(`${app.url}/#${hash}`);
    await o("[data-dock]").waitFor();
    if (scroll) await page.evaluate((y) => window.scrollTo(0, y), scroll);
  }

  /** Asks for a change on an element from the quick chat. */
  async function ask(s: Script, target: Locator, words: string) {
    app.script(s);
    await target.click({ modifiers: ["Alt"] });
    await o("[data-quick] textarea").fill(words);
    // Its entrance first: a click on a moving part may scroll the page (harness.ts, settled).
    await settled(o("[data-quick]"));
    await o("[data-quick] [data-send]").click();
  }

  it("keeps the card right of the button while an option widens it, and in place while Original shows the code on disk (A1, A2)", async () => {
    // A tall window: the card is not pushed up from the viewport's bottom, so only the width matters.
    await open("/customers/new", { width: 1280, height: 960 });
    const save = page.locator("#root button[type=submit]");
    await ask(
      {
        steps: [
          {
            tool: "src_edit",
            input: {
              path: FORM,
              old: ">Save customer<",
              new: '><span style={{ letterSpacing: "0px" /* onsite:space */ }}>Save customer</span><',
            },
          },
          {
            tool: "take_note",
            input: {
              ...NOTE,
              options: [
                { id: "space", label: "Spacing", kind: "range", min: 0, max: 6, step: 1, unit: "px", default: 0 },
              ],
            },
          },
        ],
        reply: "Done.",
      },
      save,
      "Try spacing",
    );
    // The new ask is selected: its card shows.
    await o(".tcard").waitFor();
    await idle();
    await page.waitForTimeout(300);
    const before = (await box(save)).width;
    // 3 px letter spacing in one move: the button grows.
    await o('.tcard input[data-option="space"]').fill("3");
    const space = async () => (await route<ThreadState>(page, "GET", "state")).takes[0]?.options?.[0]?.value;
    await expect.poll(space, { timeout: 10_000 }).toBe(3);
    await expect.poll(async () => (await box(save)).width, { timeout: 10_000 }).toBeGreaterThan(before + 30);
    await page.waitForTimeout(500);
    const grown = await box(save);
    // The card sits right of the grown button, off its label.
    let c = await box(o(".tcard"));
    expect(c.left).toBeGreaterThanOrEqual(grown.left + grown.width);
    expect(overlaps(c, await box(o(".flabel")))).toBe(false);
    await page.evaluate(record, HOST);
    // Original shows the code on disk, then the take again: the button shrinks and grows back.
    await o(".tcard [data-original]").click();
    await expect.poll(async () => (await box(save)).width).toBe(before);
    await page.waitForTimeout(300);
    await o(".tcard [data-original]").click();
    await expect.poll(async () => (await box(save)).width).toBe(grown.width);
    await page.waitForTimeout(300);
    const at = await recorded(page);
    // While its controls were pressed, the card stayed where it was.
    const card = only(at, "tcard");
    expect(moves(card), JSON.stringify(at)).toEqual([]);
    expect(card[0]).toMatch(/ right$/);
    c = await box(o(".tcard"));
    expect(c.left).toBeGreaterThanOrEqual(grown.left + grown.width);
  });

  it("keeps the working ask's label in place when a second ask queues next to it, and keeps the labels apart (A6, A6b)", async () => {
    await open("/customers/new", { width: 1280, height: 960 });
    const save = page.locator("#root button[type=submit]");
    const clear = page.locator("#root button[type=reset]");
    await ask(
      {
        steps: [
          { tool: "src_edit", input: { path: FORM, old: ">Save customer<", new: ">Save the customer<" } },
          { gate: "a" },
        ],
        reply: "Done A.",
      },
      save,
      "A",
    );
    await atGate(app.agent, "a");
    await o(".flabel").waitFor();
    const first = await o(".flabel").getAttribute("data-flabel");
    // The working ask's card opens beside the button, over the Clear button: Escape in it closes it.
    await o(".tcard").waitFor();
    await page.evaluate((h) => {
      const card = document.querySelector(h)!.shadowRoot!.querySelector(".tcard")!;
      card.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    }, HOST);
    await expect.poll(() => o(".tcard").count()).toBe(0);
    await page.waitForTimeout(300);
    await page.evaluate(record, HOST);
    await ask(
      { steps: [{ tool: "src_edit", input: { path: FORM, old: "Clear", new: "Clear all" } }], reply: "Done B." },
      clear,
      "B",
    );
    await o('.flabel[data-state="queued"]').waitFor();
    await page.waitForTimeout(400);
    const at = await recorded(page);
    // The label of the ask that works never moved.
    expect(moves(at[`flabel:${first}`] ?? []), JSON.stringify(at)).toEqual([]);
    // The queued ask's label sits off the working ask's label.
    const queued = await box(o('.flabel[data-state="queued"]'));
    expect(overlaps(queued, await box(o(`.flabel[data-flabel="${first}"]`)))).toBe(false);
    // Each label sits at its own element's top-left corner, outside it.
    expect(overlaps(queued, await box(clear))).toBe(false);
    expect(overlaps(await box(o(`.flabel[data-flabel="${first}"]`)), await box(save))).toBe(false);
    app.agent.open("a");
    await idle();
  });

  it("places the card once when the panel opens, against the panel's final place (C6)", async () => {
    await open("/dashboard", { width: 1280, height: 860 });
    const h2 = page.locator("h2", { hasText: "Recent activity" });
    await ask(
      {
        steps: [
          {
            tool: "src_edit",
            input: {
              path: "src/pages/Dashboard.tsx",
              old: "<h2>Recent activity</h2>",
              new: "<h2>Latest activity</h2>",
            },
          },
          { tool: "take_note", input: NOTE },
        ],
        reply: "Renamed the heading.",
      },
      h2,
      "Rename this heading",
    );
    await o(".tcard").waitFor();
    await page.waitForTimeout(400);
    await page.evaluate(record, HOST);
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await page.waitForTimeout(800);
    const at = await recorded(page);
    // At most one move: from where it was to where it stays.
    expect(moves(moves(only(at, "tcard"))), JSON.stringify(at)).toEqual([]);
    // The card is off the panel, as the panel ends up.
    expect(overlaps(await box(o(".tcard")), await box(o("[data-panel]")))).toBe(false);
  });

  it("keeps the label above the heading, and the card in place, when the chat opens and closes (A5)", async () => {
    // A short window, scrolled so the heading sits near the top: the label still fits above it.
    await open("/customers/new", { width: 1280, height: 520 }, 54);
    await ask(
      {
        steps: [
          { tool: "src_read", input: { path: PAGE } },
          { gate: "read" },
          { tool: "src_edit", input: { path: PAGE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
          { tool: "take_note", input: NOTE },
        ],
        reply: "Done.",
      },
      page.locator("h1"),
      "A clearer heading",
    );
    await atGate(app.agent, "read");
    await o(".flabel").waitFor();
    await page.waitForTimeout(300);
    await page.evaluate(record, HOST);
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await page.waitForTimeout(400);
    app.agent.open("read");
    await idle();
    await page.waitForTimeout(400);
    // The card is where it opened when the chat closes.
    const opened = only(await recorded(page), "tcard");
    await page.evaluate(record, HOST);
    await o("[data-panel] [data-close]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
    await page.waitForTimeout(400);
    const at = await recorded(page);
    const label = only(at, "flabel");
    expect(moves(label), JSON.stringify(at)).toEqual([]);
    // The label sits above the heading.
    const h1 = await box(page.locator("h1"));
    expect((await box(o(".flabel"))).top + (await box(o(".flabel"))).height).toBeLessThanOrEqual(h1.top);
    expect(moves(only(at, "tcard")), JSON.stringify({ opened, at })).toEqual([]);
  });

  it("keeps the card in the strip left of a form that fills the window when the chat opens and closes (A8)", async () => {
    // A form that fills a short window: the card goes in the strip left of it, over the sidebar.
    await open("/customers/new", { width: 1280, height: 400 }, 200);
    const form = page.locator("form.form");
    const f = await box(form);
    app.script({
      steps: [
        { tool: "src_read", input: { path: FORM } },
        { gate: "read" },
        { tool: "src_edit", input: { path: FORM, old: ">Save customer<", new: ">Create customer<" } },
        { tool: "take_note", input: NOTE },
      ],
      reply: "Done.",
    });
    // The chat is open first, so the card opens with the panel in place.
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await page.waitForTimeout(400);
    // Alt-click the form's own padding, not a field in it: the panel takes the element. Send from the panel.
    await page.keyboard.down("Alt");
    await page.mouse.click(f.left + 6, f.top + f.height / 2);
    await page.keyboard.up("Alt");
    await expect.poll(() => o(".composer .chip").count()).toBe(1);
    await o("[data-panel] textarea").fill("Clearer");
    await o("[data-panel] [data-send]").click();
    await atGate(app.agent, "read");
    await o(".flabel").waitFor();
    app.agent.open("read");
    await idle();
    await page.waitForTimeout(400);
    await page.evaluate(record, HOST);
    await o("[data-panel] [data-close]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
    await page.waitForTimeout(400);
    const at = await recorded(page);
    // The card opened in the strip left of the form, and stayed there when the chat closed.
    const card = only(at, "tcard");
    expect(moves(card), JSON.stringify(at)).toEqual([]);
    expect(card[0]).toMatch(/ left$/);
    expect(overlaps(await box(o(".tcard")), await box(form))).toBe(false);
    expect(moves(only(at, "flabel")), JSON.stringify(at)).toEqual([]);
  });
});
