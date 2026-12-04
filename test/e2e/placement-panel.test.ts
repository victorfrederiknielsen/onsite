// Placement with the panel open in a real Chrome, with the fake
// agent. The card of a take's note keeps its side when the chat is open
// and the element grows, keeps its top when a slider lets go, does not
// switch sides back and forth while the page scrolls past the panel, keeps
// off the quick chat, and shows for a take that removes its element.
// Every click on an overlay part is a mouse click at its center after its
// entrance: a Playwright click on a part in page space may scroll the page.

import type { FakeAgent } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, settled, startApp } from "./harness.ts";

const FORM = "src/components/CustomerForm.tsx";
const PAGE = "src/pages/Customers.tsx";
const NOTE = { title: "A note", why: "A sentence on why this take helps the page.", points: ["**One** point", "Two"] };

type Box = { left: number; top: number; width: number; height: number };

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

/** Waits until the fake agent waits at a gate. It runs in this process, so this polls it. */
async function atGate(agent: FakeAgent, gate: string) {
  for (let t = 0; t < 10_000 && !agent.waitsAt(gate); t += 10) await new Promise((r) => setTimeout(r, 10));
  if (!agent.waitsAt(gate)) throw new Error(`the agent never reached ${gate}`);
}

/** Starts the record in the page: on each frame, the card's style left, top and width, and its side. */
function record(host: string) {
  const w = window as unknown as { __card: string[]; __stop: boolean };
  w.__card = [];
  w.__stop = false;
  const root = document.querySelector(host)!.shadowRoot!;
  const tick = () => {
    if (w.__stop) return;
    const c = root.querySelector<HTMLElement>(".tcard");
    const at = c && !c.hidden ? `${c.style.left},${c.style.top},${c.style.width} ${c.dataset.side ?? ""}` : "none";
    if (w.__card.at(-1) !== at) w.__card.push(at);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Stops the record and returns the card's places in turn, once each time they changed. */
const recorded = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __card: string[]; __stop: boolean };
    w.__stop = true;
    return w.__card;
  });

/** The sides in a record, once each time the side changed. */
function sides(places: string[]): string[] {
  const out: string[] = [];
  for (const p of places) {
    const side = p.split(" ")[1];
    if (side && out.at(-1) !== side) out.push(side);
  }
  return out;
}

describe.skipIf(!chrome)("placement with the panel open (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  // A part can be in the DOM but not laid out for a frame, such as a frame's
  // label before its first placement: wait until it has a box.
  const box = async (l: Locator): Promise<Box> => {
    let b = await l.boundingBox();
    for (let i = 0; !b && i < 40; i++) {
      await page.waitForTimeout(50);
      b = await l.boundingBox();
    }
    if (!b) throw new Error(`no box for ${l}`);
    return { left: b.x, top: b.y, width: b.width, height: b.height };
  };
  /** Clicks an overlay part with the mouse at its center, after its entrance. */
  const tap = async (l: Locator, mods: string[] = []) => {
    await l.first().waitFor();
    await settled(l.first());
    const b = await box(l.first());
    for (const m of mods) await page.keyboard.down(m);
    await page.mouse.click(b.left + b.width / 2, b.top + b.height / 2);
    for (const m of mods) await page.keyboard.up(m);
  };
  /** Alt-clicks a point of the page with the mouse. */
  const altClick = async (x: number, y: number) => {
    await page.keyboard.down("Alt");
    await page.mouse.click(x, y);
    await page.keyboard.up("Alt");
  };
  /** Types an ask in the quick chat and sends it. */
  const send = async (words: string) => {
    await tap(o("[data-quick] textarea"));
    await page.keyboard.insertText(words);
    await tap(o("[data-quick] [data-send]"));
  };
  const idle = () =>
    expect
      .poll(async () => (await route<ThreadState>(page, "GET", "state")).running.length, { timeout: 10_000 })
      .toBe(0);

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

  /** Starts a new app and opens a page on it, after Vite's first reload, if it does one. */
  async function open(hash: string, viewport: { width: number; height: number }) {
    app = await startApp();
    page = await browser.newPage({ viewport });
    await page.goto(`${app.url}/#${hash}`);
    await o("[data-dock]").waitFor();
    await page.waitForTimeout(600);
    await o("[data-dock]").waitFor();
  }

  /** Adds a stamped block outside React, at a place in the document. */
  const addBlock = (css: string) =>
    page.evaluate((c) => {
      const el = document.createElement("div");
      el.setAttribute("data-onsite-src", "src/Block.tsx:1:1");
      el.setAttribute("data-block", "");
      el.style.cssText = `background: rgb(20, 60, 230); ${c}`;
      document.body.append(el);
    }, css);

  it("keeps the card on its side with the chat open as the button grows, and its top when the slider lets go (A2-2, A2-5)", async () => {
    // A short window: the card meets the viewport's bottom, so a taller card would move up.
    await open("/customers/new", { width: 1280, height: 620 });
    const save = page.locator("#root button[type=submit]");
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: {
            path: FORM,
            old: ">Save customer<",
            new: '><span style={{ letterSpacing: "0px" /* onsite:space */, textTransform: "none" /* onsite:case */ }}>Save customer</span><',
          },
        },
        { gate: "w" },
        {
          tool: "take_note",
          input: {
            ...NOTE,
            options: [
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
              { id: "space", label: "Spacing", kind: "range", min: 0, max: 6, step: 1, unit: "px", default: 0 },
            ],
          },
        },
      ],
      reply: "Done.",
    });
    const s = await box(save);
    await altClick(s.left + s.width / 2, s.top + s.height / 2);
    await send("Try spacing");
    await atGate(app.agent, "w");
    // The chat opens: the panel takes the right side of the window, on the new ask's chat.
    await tap(o("[data-dock]"));
    await o("[data-panel]").waitFor();
    expect(await o("[data-panel] .head h2").textContent()).toBe("Save customer");
    await page.waitForTimeout(400);
    app.agent.open("w");
    await o(".tcard").waitFor();
    await idle();
    await page.waitForTimeout(700);
    await page.evaluate(record, HOST);
    // A real drag of the slider: the chips row shows while the pointer is down, and the card stays on release.
    const range = await box(o('.tcard input[data-option="space"]'));
    const y = range.top + range.height / 2;
    await page.mouse.move(range.left + 2, y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(range.left + 2 + (range.width * i) / 6, y);
      await page.waitForTimeout(40);
    }
    await page.mouse.up();
    const option = async (id: string) =>
      (await route<ThreadState>(page, "GET", "state")).takes[0]?.options?.find((x) => x.id === id)?.value;
    await expect.poll(() => option("space"), { timeout: 10_000 }).toBe(6);
    await page.waitForTimeout(600);
    expect((await box(o('.tcard input[data-option="space"]'))).top).toBe(range.top);
    const released = await recorded(page);
    // The top never changed. With no bar wider than the button, the card follows the button's right edge as
    // the spacing widens it, and stays right of it.
    const xy = released.map((p) => (p.split(" ")[0] ?? "").split(",").map((n) => Number.parseFloat(n)));
    expect(new Set(xy.map(([, top]) => top)).size, JSON.stringify(released)).toBe(1);
    expect(sides(released)).toEqual(["right"]);
    const grown = await box(save);
    expect((await box(o(".tcard"))).left).toBeGreaterThanOrEqual(grown.left + grown.width);
    // Capitals widen the button: the card stays right of it, narrowed to the panel's edge.
    const wide = (await box(save)).width;
    await page.evaluate(record, HOST);
    await tap(o('.tcard [data-value="uppercase"]'));
    await expect.poll(() => option("case"), { timeout: 10_000 }).toBe("uppercase");
    await expect.poll(async () => (await box(save)).width, { timeout: 10_000 }).toBeGreaterThan(wide + 10);
    await page.waitForTimeout(500);
    const places = await recorded(page);
    expect(sides(places), JSON.stringify(places)).toEqual(["right"]);
    const card = await box(o(".tcard"));
    expect(overlaps(card, await box(o("[data-panel]")))).toBe(false);
    expect(overlaps(card, await box(save))).toBe(false);
  });

  it("does not switch the card's side back and forth while the page scrolls past the panel (B2-2)", async () => {
    await open("/invoices", { width: 1440, height: 1000 });
    await addBlock("position: absolute; left: 600px; top: 500px; width: 160px; height: 90px;");
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: {
            path: "src/styles.css",
            old: "/* ─── The shell: sidebar, canvas, top bar",
            new: "/* ─── The shell: the sidebar, canvas, top bar",
          },
        },
        { tool: "take_note", input: { ...NOTE, points: ["One point", "Two points", "Three points"] } },
      ],
      reply: "Done.",
    });
    await page.evaluate(() => window.scrollTo(0, 500));
    await page.waitForTimeout(300);
    const b = await box(page.locator("[data-block]"));
    await altClick(b.left + 80, b.top + 45);
    await send("note it");
    await o(".tcard").waitFor();
    await idle();
    await page.waitForTimeout(600);
    // The panel opens at the dock, on the right.
    await tap(o("[data-dock]"));
    await o("[data-panel]").waitFor();
    await page.waitForTimeout(900);
    await page.mouse.move(150, 970);
    await page.evaluate(record, HOST);
    // Two passes: 700 px down and back up, in wheel ticks of 40 px.
    for (let k = 0; k < 2; k++) {
      for (const dir of [1, -1]) {
        for (let i = 0; i < 18; i++) {
          await page.mouse.wheel(0, dir * 40);
          await page.waitForTimeout(24);
        }
      }
    }
    await page.waitForTimeout(500);
    const places = await recorded(page);
    // Before, the card went from right to left and back 12 times. Now it keeps its side.
    const s = sides(places.filter((p) => p !== "none"));
    expect(s.length, JSON.stringify(places)).toBeLessThanOrEqual(2);
  });

  it("keeps the quick chat and the card off each other (B2-6)", async () => {
    await open("/invoices", { width: 1280, height: 860 });
    await addBlock("position: absolute; left: 520px; top: 700px; width: 160px; height: 90px;");
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: {
            path: "src/styles.css",
            old: "/* ─── The shell: sidebar, canvas, top bar",
            new: "/* ─── The shell: the sidebar, canvas, top bar",
          },
        },
        { tool: "take_note", input: NOTE },
      ],
      reply: "Done.",
    });
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(300);
    const b = await box(page.locator("[data-block]"));
    await altClick(b.left + 80, b.top + 45);
    await send("note it");
    await o(".tcard").waitFor();
    await idle();
    await page.waitForTimeout(800);
    // The person selects the element again: the quick chat opens beside it.
    await altClick(b.left + 80, b.top + 45);
    await o("[data-quick] textarea").waitFor();
    await page.waitForTimeout(600);
    const quick = await box(o("[data-quick] .pbox"));
    expect(overlaps(quick, await box(o(".tcard")))).toBe(false);
  });

  it("shows the note card of a take that removes its element, beside the element's last place (A2-8)", async () => {
    await open("/customers/new", { width: 1280, height: 600 });
    const lead =
      '<p className="muted lead">Add a customer to send them invoices. You can change these details later.</p>';
    app.script({
      steps: [
        { gate: "w" },
        { tool: "src_edit", input: { path: PAGE, old: lead, new: `{false && ${lead}}` } },
        { tool: "take_note", input: NOTE },
      ],
      reply: "Removed the lead.",
    });
    const p = await box(page.locator("p.lead"));
    await altClick(p.left + 20, p.top + p.height / 2);
    await send("Remove this");
    await o(".flabel").waitFor();
    await atGate(app.agent, "w");
    await page.waitForTimeout(400);
    app.agent.open("w");
    await expect.poll(() => page.locator("p.lead").count(), { timeout: 10_000 }).toBe(0);
    await idle();
    await page.waitForTimeout(600);
    // The card shows beside the lead's last place, off the label that stays there.
    expect(await o(".tcard").isVisible()).toBe(true);
    const card = await box(o(".tcard"));
    expect(overlaps(card, await box(o(".flabel")))).toBe(false);
    expect(Math.abs(card.top - (p.top + p.height + 4 + 12))).toBeLessThan(60);
  });
});
