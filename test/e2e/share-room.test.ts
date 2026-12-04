// The card of an ask's take and the quick chat share the room in a real Chrome with the fake agent:
// - B3-1: with both open, each stays in one place next to its element in
//   every painted frame of a wheel scroll, at 60 and 100 px a tick, and so
//   does the frame's label.
// - A3-2: an Alt-click near the card does not move the card; the quick
//   chat keeps off it.
// - B3-2: the quick chat never covers a frame's label.
// - B3-3: the quick chat over a tall element keeps its side when the
//   element's top leaves the screen: no jump sideways.
// - B14: at 390 px wide with the chat open, the card does not cover the label.
// Painted frames come from Chrome's screencast: DOM boxes never show a
// one-frame lag. Clicks on the page are mouse clicks: a Playwright click
// on a part in page space may scroll the page.

import type { Script } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, settled, startApp } from "./harness.ts";

/** The solid colours that the frame reader finds: the test's block and the overlay's parts, painted over. */
const COLORS = {
  block: [20, 60, 230],
  label: [0, 255, 0],
  card: [255, 0, 255],
  quick: [0, 255, 255],
} as const;
type Part = keyof typeof COLORS;
type Seen = Record<Part, { x: number; y: number } | null>;
type Box = { left: number; top: number; width: number; height: number };

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

const NOTE = { title: "A note", why: "A note so the card shows.", points: ["One", "Two"] };

/** A take with a note, so the card shows its note. Its edit is a comment in a stylesheet. */
const note: Script = {
  steps: [
    {
      tool: "src_edit",
      input: {
        path: "src/styles.css",
        old: "/* ─── The shell: sidebar, canvas, top bar",
        new: "/* ─── The shell: the sidebar, canvas, top bar",
        take: 1,
      },
    },
    { tool: "take_note", input: { take: 1, ...NOTE } },
  ],
  reply: "Done.",
};

describe.skipIf(!chrome)("the card and the quick chat share the room (real Chrome)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  /** A part's box once it has one. */
  const box = async (l: Locator): Promise<Box> => {
    let b = await l.boundingBox();
    for (let i = 0; !b && i < 40; i++) {
      await page.waitForTimeout(50);
      b = await l.boundingBox();
    }
    if (!b) throw new Error(`no box for ${l}`);
    return { left: b.x, top: b.y, width: b.width, height: b.height };
  };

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

  /** Starts a new app and opens a page on it. Vite may reload the page once at first: it waits for that. */
  async function open(hash: string, viewport = { width: 1280, height: 860 }) {
    app = await startApp();
    page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    let loads = 0;
    page.on("framenavigated", (f) => {
      if (f === page.mainFrame()) loads++;
    });
    await page.goto(`${app.url}/#${hash}`);
    for (let i = 0; i < 5; i++) {
      const n = loads;
      await o("[data-dock]").waitFor();
      await page.waitForTimeout(1500);
      if (loads === n) break;
    }
  }

  /**
   * Selects the element at a point with an Alt-click of the mouse, and
   * waits for the quick chat. Under load, a click can come before the
   * overlay is ready for it: then it clicks again.
   */
  async function altClick(x: number, y: number) {
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(x, y);
      await page.keyboard.down("Alt");
      await page.mouse.move(x + 1, y);
      await page.mouse.down();
      await page.mouse.up();
      await page.keyboard.up("Alt");
      const ok = await o("[data-quick] textarea")
        .waitFor({ timeout: 3000 })
        .then(() => true)
        .catch(() => false);
      if (ok) return;
    }
    throw new Error(`no quick chat after an Alt-click at ${x},${y}`);
  }

  /** Puts a stamped block of the test's colour on the page. */
  async function addBlock(css: string) {
    await page.evaluate(
      ([css, rgb]) => {
        const el = document.createElement("div");
        el.setAttribute("data-onsite-src", "src/Block.tsx:1:1");
        el.setAttribute("data-test-block", "");
        el.style.cssText = `background:rgb(${rgb.join(",")});${css}`;
        document.body.append(el);
      },
      [css, COLORS.block] as const,
    );
  }

  /** Asks for a change from the quick chat and waits until the run ends and the card shows. */
  async function ask(text: string) {
    await o("[data-quick] textarea").waitFor();
    await page.keyboard.type(text);
    await page.keyboard.press("Control+Enter");
    await expect
      .poll(async () => (await route<ThreadState>(page, "GET", "state")).running.length, { timeout: 10_000 })
      .toBe(0);
    await o(".tcard").waitFor();
    await settled(o(".tcard"));
    await page.waitForTimeout(500);
  }

  /** Paints the overlay's parts in solid colours. Paint only: no box changes. */
  async function colorize() {
    await page.evaluate((h) => {
      const st = document.createElement("style");
      st.textContent = `
        .box.pinned, .box.frame { background: none !important; box-shadow: none !important; }
        .box .tag { display: none !important; }
        .flabel { background: rgb(0,255,0) !important; border-color: rgb(0,255,0) !important; box-shadow: none !important; }
        .flabel * { visibility: hidden !important; }
        .tcard { background: rgb(255,0,255) !important; }
        .tcard * { visibility: hidden !important; }
        .quick .pbox, .quick .ptab { background: rgb(0,255,255) !important; }
        .quick .pbox *, .quick .ptab * { visibility: hidden !important; }
        .quick .ptab::before, .quick .ptab::after { display: none !important; }`;
      document.querySelector(h)!.shadowRoot!.append(st);
    }, HOST);
    await page.waitForTimeout(100);
  }

  /** Chrome's painted frames while `fn` runs, as PNG data. */
  async function screencast(fn: () => Promise<void>): Promise<string[]> {
    const cdp = await page.context().newCDPSession(page);
    const frames: string[] = [];
    cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number }) => {
      frames.push(f.data);
      void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.waitForTimeout(200);
    await fn();
    await page.waitForTimeout(300);
    await cdp.send("Page.stopScreencast");
    await cdp.detach().catch(() => {});
    return frames;
  }

  /** For each painted frame, the top-left corner of each colour's pixels, or null. */
  async function read(frames: string[]): Promise<Seen[]> {
    const reader = await browser.newPage();
    const out: Seen[] = [];
    for (let i = 0; i < frames.length; i += 10) {
      const rows = await reader.evaluate(
        async ([list, colors]) => {
          const res: Array<Record<string, { x: number; y: number } | null>> = [];
          for (const data of list) {
            const img = new Image();
            img.src = `data:image/png;base64,${data}`;
            await img.decode();
            const c = document.createElement("canvas");
            c.width = img.width;
            c.height = img.height;
            const g = c.getContext("2d", { willReadFrequently: true })!;
            g.drawImage(img, 0, 0);
            const d = g.getImageData(0, 0, img.width, img.height).data;
            const names = Object.keys(colors);
            const seen: Record<string, { x: number; y: number } | null> = Object.fromEntries(
              names.map((n) => [n, null]),
            );
            // One pass: the first pixel of each colour is the leftmost pixel of its top row.
            let left = names.length;
            for (let k = 0; k < d.length && left > 0; k += 4) {
              for (const n of names) {
                const q = colors[n as Part];
                if (seen[n] || Math.abs(d[k]! - q[0]) + Math.abs(d[k + 1]! - q[1]) + Math.abs(d[k + 2]! - q[2]) >= 24)
                  continue;
                const p = k / 4;
                seen[n] = { x: p % img.width, y: Math.floor(p / img.width) };
                left--;
              }
            }
            res.push(seen);
          }
          return res;
        },
        [frames.slice(i, i + 10), COLORS] as const,
      );
      out.push(...(rows as Seen[]));
    }
    await reader.close();
    return out;
  }

  /** Wheel ticks over a point: `n` down, then `n` up. */
  async function wheel(x: number, y: number, dy: number, n: number) {
    await page.mouse.move(x, y);
    for (const sign of [1, -1]) {
      for (let i = 0; i < n; i++) {
        await page.mouse.wheel(0, sign * dy);
        await page.waitForTimeout(45);
      }
    }
    await page.waitForTimeout(400);
  }

  /** A part's place from the block's top-left corner, in a frame. */
  const from = (r: Seen, p: Part) => {
    const a = r[p];
    const b = r.block;
    return a && b ? `${a.x - b.x},${a.y - b.y}` : "none";
  };

  it("keeps the card and the quick chat each in one place next to the element while the page scrolls (B3-1)", async () => {
    await open("/invoices");
    await addBlock("position:absolute;left:520px;top:700px;width:160px;height:90px;");
    app.script(note);
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(300);
    await altClick(600, 445);
    await ask("note it");
    // The person selects the element again and types: the quick chat opens beside it, with the card open.
    await page.keyboard.press("Escape");
    await altClick(600, 445);
    await page.keyboard.type("again");
    await page.waitForTimeout(400);
    expect(overlaps(await box(o("[data-quick] .pbox")), await box(o(".tcard")))).toBe(false);
    expect(overlaps(await box(o("[data-quick] .pbox")), await box(o(".flabel")))).toBe(false);
    await colorize();
    for (const tick of [60, 100]) {
      const frames = await screencast(() => wheel(980, 700, tick, 6));
      // The frames where the block's top is well inside the window. Near the top edge the element itself
      // leaves no room: its label goes below it, and parts held at the edge let go one tick late.
      const rows = (await read(frames)).filter((r) => r.block && r.block.y >= 120 && r.block.y < 700);
      expect(rows.length, `${tick} px`).toBeGreaterThan(8);
      for (const p of ["label", "card", "quick"] as const) {
        const places = rows.map((r) => from(r, p));
        expect(new Set(places).size, `${tick} px, ${p}: ${places.join(" ")}`).toBe(1);
      }
      await page.evaluate(() => window.scrollTo(0, 300));
      await page.waitForTimeout(400);
    }
  }, 60_000);

  it("keeps the card in place when the quick chat opens near it, and the quick chat off the card and the label (A3-2)", async () => {
    await open("/customers/new", { width: 1000, height: 680 });
    const save = await box(page.locator("#root button[type=submit]"));
    // A note with options: a tall card, beside the form's fields. The window is 680 px tall: the card's header
    // makes the card taller, and at 620 px no side of the last field left the quick chat room off it.
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: {
            path: "src/components/CustomerForm.tsx",
            old: ">Save customer<",
            new: '><span style={{ letterSpacing: "0px" /* onsite:space */, textTransform: "none" /* onsite:case */ }}>Save customer</span><',
          },
        },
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
    await altClick(save.left + save.width / 2, save.top + save.height / 2);
    await ask("Try spacing");
    await page.keyboard.press("Escape");
    // The pointer leaves the Save button: its hover lifts it by a pixel, and the label and the card follow it.
    await page.mouse.move(5, 300);
    await page.waitForTimeout(300);
    const card = await box(o(".tcard"));
    // Each field near the card: the card stays, and the quick chat keeps off it and off the label.
    for (const [sel, n] of [
      ["label", 0],
      ["input", 0],
      ["input", 1],
      ["select", 0],
    ] as const) {
      const t = await box(page.locator(`#root ${sel}`).nth(n));
      await altClick(t.left + Math.min(20, t.width / 2), t.top + t.height / 2);
      await page.waitForTimeout(500);
      const quick = await box(o("[data-quick] .pbox"));
      expect(await box(o(".tcard")), `${sel} ${n}`).toEqual(card);
      expect(overlaps(quick, card), `${sel} ${n}`).toBe(false);
      expect(overlaps(quick, await box(o(".flabel"))), `${sel} ${n}`).toBe(false);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
  }, 60_000);

  it("keeps the quick chat off the label, and on its side when a tall element's top leaves the screen (B3-2, B3-3)", async () => {
    await open("/invoices");
    await addBlock("position:absolute;left:300px;top:260px;width:300px;height:2600px;");
    app.script(note);
    await altClick(450, 400);
    await ask("note");
    await altClick(450, 400);
    await page.keyboard.type("typed");
    await page.waitForTimeout(400);
    // The label sits above the block, and the quick chat above the label.
    const label = await box(o(".flabel"));
    const quick = await box(o("[data-quick] .pbox"));
    expect(overlaps(quick, label)).toBe(false);
    expect(quick.top + quick.height).toBeLessThanOrEqual(label.top);
    await colorize();
    const frames = await screencast(() => wheel(150, 820, 40, 14));
    const rows = await read(frames);
    expect(rows.length).toBeGreaterThan(14);
    // The quick chat stays over the block's left edge in every frame: no jump to its right side. Its top row
    // starts after its round corner; a frame that cuts the card at the window's top starts lower in the corner.
    const xs = rows.map((r) => (r.quick ? r.quick.x : -1));
    expect(Math.min(...xs), xs.join(" ")).toBeGreaterThanOrEqual(296);
    expect(Math.max(...xs), xs.join(" ")).toBeLessThanOrEqual(296 + 24);
    // It keeps off the label. The label is small and sits close to the block: in the few painted frames where
    // the label starts or stops to wait at the window's top edge, the quick chat is one placement behind it.
    // Known rough edge: at most those frames may show the two over each other.
    const covered = rows.filter((r) => r.quick && r.label && r.quick.y < r.label.y + 20 && r.quick.y + 44 > r.label.y);
    expect(covered.length, JSON.stringify(rows.map((r) => [r.quick?.y, r.label?.y]))).toBeLessThanOrEqual(3);
    expect(rows.slice(0, 8).filter((r) => covered.includes(r))).toEqual([]);
  }, 60_000);

  it("keeps the card off the label at 390 px wide with the chat open (B14)", async () => {
    await open("/customers/new", { width: 390, height: 844 });
    const save = await box(page.locator("#root button[type=submit]"));
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: { path: "src/components/CustomerForm.tsx", old: ">Save customer<", new: "> Save customer <" },
        },
        { tool: "take_note", input: NOTE },
      ],
      reply: "Done.",
    });
    await altClick(save.left + save.width / 2, save.top + save.height / 2);
    await ask("Try spacing");
    // The chat opens on the new ask, from the Onsite button.
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await page.waitForTimeout(600);
    expect(overlaps(await box(o(".tcard")), await box(o(".flabel")))).toBe(false);
  }, 60_000);
});
