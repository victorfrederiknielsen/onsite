// Placement that holds in a real Chrome, with the fake agent. The
// page records, on every frame, where the layer puts each frame's label:
// its style left and top, which the entrance animations do not touch.
// The tests change the page around the labels, such as a second ask and
// the panel that opens and closes, and check that they stay put.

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
 * Starts the record in the page: on each frame, for each label,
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
    for (const el of root.querySelectorAll<HTMLElement>(".flabel")) {
      const ask = el.dataset.flabel ?? "";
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

/** The values of one kind of part, such as "flabel", whatever its ask. */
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
    // No card covers the Clear button.
    expect(await o(".tcard").count()).toBe(0);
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
  it("keeps the label above the heading when the chat opens and closes (A5)", async () => {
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
    await o("[data-panel] [data-close]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
    await page.waitForTimeout(400);
    const at = await recorded(page);
    const label = only(at, "flabel");
    expect(moves(label), JSON.stringify(at)).toEqual([]);
    // The label sits above the heading.
    const h1 = await box(page.locator("h1"));
    expect((await box(o(".flabel"))).top + (await box(o(".flabel"))).height).toBeLessThanOrEqual(h1.top);
  });
});
