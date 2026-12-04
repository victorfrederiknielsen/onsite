// Page space that holds nothing and parts that the viewport's edge holds
//, in a real Chrome with the fake agent:
// - B2-1: a page that collapses by a CSS transition, with nothing drawn,
//   gets shorter as it would without Onsite.
// - B2-3, A2-3: a frame's label, a card and the quick chat held at the
//   viewport's edge, and the label of a frame whose element is gone, stay
//   where they are in every painted frame of a wheel scroll.
// - B2-4: drawings in a sticky container stay on it in the frame where it
//   sticks or stops sticking.
// - B2-7: the wheel over a part with nothing to scroll scrolls the page.
// Painted frames come from Chrome's screencast: DOM boxes never show a
// one-frame lag.

import type { Script } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, settled, startApp } from "./harness.ts";

/** The solid colours that the frame reader finds: the test's block and the overlay's parts, painted over. */
const COLORS = {
  block: [20, 60, 230],
  outline: [255, 0, 0],
  label: [0, 255, 0],
  card: [255, 0, 255],
  quick: [0, 255, 255],
} as const;
type Part = keyof typeof COLORS;
type Seen = Record<Part, { x: number; y: number } | null>;

/**
 * A take with a note, so the label and the card show. Its edit is a comment in
 * a stylesheet. Each test edits another line: a take that an earlier test
 * left shown changes the file that the next run sees.
 */
const note = (path: string, old: string, now: string): Script => ({
  steps: [
    { tool: "src_edit", input: { path, old, new: now, take: 1 } },
    {
      tool: "take_note",
      input: { take: 1, title: "A note", why: "A note so the card shows.", points: ["One", "Two"] },
    },
  ],
  reply: "Done.",
});

describe.skipIf(!chrome)("page space that holds nothing, and parts held at the edge (real Chrome)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const scrollY = () => page.evaluate(() => window.scrollY);

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  /** A new page at a route, with the overlay ready. Vite may reload the page once at first: it waits for that. */
  async function open(hash: string, viewport = { width: 1280, height: 860 }) {
    await page?.close();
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
   * waits for the quick chat. A Playwright click on a part in page space can
   * scroll the page. Under load, a click can come before the overlay is
   * ready for it: then it clicks again.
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

  /**
   * Puts a stamped block of the test's colour on the page. Each block has a
   * stamp of its own: the frames of an earlier test's runs must not find it.
   */
  let blocks = 0;
  async function addBlock(css: string, parent = "body") {
    blocks++;
    await page.evaluate(
      ([css, parent, rgb, n]) => {
        const el = document.createElement("div");
        el.setAttribute("data-onsite-src", `src/Block${n}.tsx:1:1`);
        el.setAttribute("data-test-block", "");
        el.style.cssText = `background:rgb(${rgb.join(",")});${css}`;
        document.querySelector(parent)!.append(el);
      },
      [css, parent, COLORS.block, blocks] as const,
    );
  }

  /** Asks for a change from the quick chat and waits until the run ends. */
  async function ask(text: string) {
    const replies = async () => {
      const s = await route<ThreadState>(page, "GET", "state");
      return s.running.length ? -1 : s.entries.filter((e) => e.who === "agent").length;
    };
    const before = await replies();
    await o("[data-quick] textarea").waitFor();
    await page.keyboard.type(text);
    await page.keyboard.press("Control+Enter");
    // The run ended with a new reply.
    await expect.poll(replies, { timeout: 10_000 }).toBeGreaterThan(before);
  }

  /** Paints the overlay's parts in solid colours. Paint only: no box changes. */
  async function colorize() {
    await page.evaluate((h) => {
      const st = document.createElement("style");
      st.textContent = `
        .box.pinned, .box.frame { box-shadow: inset 0 0 0 3px rgb(255,0,0) !important; background: none !important; }
        .box .tag { display: none !important; }
        .flabel { background: rgb(0,255,0) !important; border-color: rgb(0,255,0) !important; box-shadow: none !important; border-radius: 0 !important; }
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

  /** Wheel ticks over a point: `n` down, then `n` up, twice. */
  async function wheel(x: number, y: number, dy: number, n: number, wait = 40) {
    await page.mouse.move(x, y);
    for (let k = 0; k < 2; k++) {
      for (const sign of [1, -1]) {
        for (let i = 0; i < n; i++) {
          await page.mouse.wheel(0, sign * dy);
          await page.waitForTimeout(wait);
        }
      }
    }
  }

  const at = (p: { x: number; y: number } | null) => (p ? `${p.x},${p.y}` : "none");

  it("keeps the page's own height when it collapses with nothing drawn (B2-1)", async () => {
    await open("/settings");
    await page.evaluate(() => {
      const st = document.createElement("style");
      st.textContent = "#t-acc{height:1500px;transition:height 300ms ease} #t-acc.closed{height:0}";
      document.head.append(st);
      const d = document.createElement("div");
      d.id = "t-acc";
      document.querySelector("main, #root")!.append(d);
    });
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, 3000);
    await expect.poll(scrollY).toBeGreaterThan(1000);
    await page.waitForTimeout(300);
    const before = await scrollY();
    // A class on the app's own element: the page collapses with no change to the DOM's tree.
    await page.evaluate(() => document.getElementById("t-acc")!.classList.add("closed"));
    await page.waitForTimeout(800);
    const now = await page.evaluate((h) => {
      const se = document.scrollingElement!;
      const withOnsite = se.scrollHeight;
      const host = document.querySelector<HTMLElement>(h)!;
      host.style.display = "none";
      const without = se.scrollHeight;
      host.style.display = "";
      const mid = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      return {
        withOnsite,
        without,
        y: window.scrollY,
        vh: innerHeight,
        content: document.getElementById("root")!.contains(mid),
        spaces: [...host.shadowRoot!.querySelectorAll<HTMLElement>(".pagespace")].map((s) => s.style.height),
      };
    }, HOST);
    // The page is as tall as without Onsite, and the scroll went up with its end.
    expect(now.withOnsite).toBe(now.without);
    expect(now.y).toBeLessThan(before - 1000);
    expect(now.y + now.vh).toBeLessThanOrEqual(now.withOnsite + 1);
    // The screen shows the app, not blank space below it.
    expect(now.content).toBe(true);
    expect(now.spaces).toEqual(["0px", "0px"]);
    // One small wheel tick moves the page a small step, not a jump.
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(300);
    expect(now.y - (await scrollY())).toBeLessThanOrEqual(100);
  }, 45_000);

  it("keeps a label, a card and the quick chat held at the viewport's edge still on each wheel tick (B2-3)", async () => {
    await open("/invoices");
    // A block taller than the viewport: scrolled into it, its parts sit at the top edge.
    await addBlock("position:absolute;left:300px;top:260px;width:300px;height:2600px;");
    app.script(
      note(
        "src/styles.css",
        "/* ─── The shell: sidebar, canvas, top bar",
        "/* ─── The shell: the sidebar, canvas, top bar",
      ),
    );
    await altClick(450, 400);
    await ask("note");
    await o(".tcard").waitFor();
    await settled(o(".tcard"));
    // Select it again: the quick chat opens beside it.
    await altClick(450, 400);
    await o("[data-quick] textarea").waitFor();
    await page.keyboard.type("typed");
    await page.mouse.move(150, 820);
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, 100);
      await page.waitForTimeout(40);
    }
    await expect.poll(scrollY).toBeGreaterThan(700);
    await page.waitForTimeout(500);
    await colorize();
    const frames = await screencast(() => wheel(150, 820, 100, 4, 50));
    const rows = await read(frames);
    expect(rows.length).toBeGreaterThan(8);
    // The page did scroll: the block's left edge stays, but the frames differ in what they show.
    for (const p of ["label", "card", "quick"] as const) {
      const places = rows.map((r) => at(r[p]));
      expect(
        places.filter((x) => x === "none"),
        `${p}: ${places.join(" ")}`,
      ).toEqual([]);
      expect(new Set(places).size, `${p}: ${places.join(" ")}`).toBe(1);
    }
  }, 45_000);

  it("keeps the label of a frame whose element is gone still on each wheel tick (A2-3)", async () => {
    await open("/customers/new", { width: 1280, height: 420 });
    const lead =
      '<p className="muted lead">Add a customer to send them invoices. You can change these details later.</p>';
    app.script({
      steps: [
        { tool: "src_edit", input: { path: "src/pages/Customers.tsx", old: lead, new: `{false && ${lead}}` } },
        { tool: "take_note", input: { title: "Lead", why: "Why.", points: ["One"] } },
      ],
      reply: "Done.",
    });
    const b = (await page.locator("p.lead").boundingBox())!;
    await altClick(b.x + 20, b.y + b.height / 2);
    await ask("Remove it");
    await o(".flabel:not([hidden])").waitFor();
    await expect.poll(() => page.locator("p.lead").count()).toBe(0);
    await page.waitForTimeout(500);
    // Close the card with Escape in it: the test reads the label alone, which stays at its last place.
    await o(".tcard").waitFor();
    await page.evaluate((h) => {
      const card = document.querySelector(h)!.shadowRoot!.querySelector(".tcard")!;
      card.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    }, HOST);
    await expect.poll(() => o(".tcard").count()).toBe(0);
    await page.waitForTimeout(300);
    await colorize();
    await page.evaluate(() => {
      const w = window as unknown as { maxY: number };
      w.maxY = 0;
      addEventListener("scroll", () => {
        w.maxY = Math.max(w.maxY, window.scrollY);
      });
    });
    const frames = await screencast(() => wheel(900, 300, 40, 5, 20));
    // The page did scroll under the label.
    expect(await page.evaluate(() => (window as unknown as { maxY: number }).maxY)).toBeGreaterThan(100);
    const rows = await read(frames);
    const places = rows.map((r) => at(r.label));
    expect(
      places.filter((x) => x === "none"),
      places.join(" "),
    ).toEqual([]);
    expect(new Set(places).size, places.join(" ")).toBe(1);
    expect(frames.length).toBeGreaterThan(8);
  }, 45_000);

  it("keeps the drawings in a sticky container on it where it sticks and stops sticking (B2-4)", async () => {
    await open("/projects/new");
    // The stepper sticks 16 px under the top; a tall form lets it stick.
    await page.evaluate(() => {
      const s = document.createElement("div");
      s.style.cssText = "height:1600px";
      document.querySelector(".wizard-body")!.append(s);
    });
    await addBlock("width:120px;height:40px;margin-top:6px;", ".stepper");
    app.script(note("src/components/wizard/wizard.css", "  top: 16px;", "  top: 16px; /* a take */"));
    const b = (await page.locator("[data-test-block]").boundingBox())!;
    await altClick(b.x + 60, b.y + 20);
    await ask("note");
    await o(".flabel:not([hidden])").waitFor();
    await page.waitForTimeout(600);
    await colorize();
    await page.mouse.move(700, 600);
    await page.waitForTimeout(200);
    const frames = await screencast(() => wheel(700, 600, 40, 8, 30));
    const rows = await read(frames);
    // The block's top passes the point where the stepper sticks: it is painted at several heights, then stays.
    const seen = rows.filter((r) => r.block && r.block.y > 70);
    expect(new Set(seen.map((r) => r.block!.y)).size).toBeGreaterThan(3);
    for (const p of ["outline", "label"] as const) {
      const off = seen.filter((r) => r[p]).map((r) => r[p]!.y - r.block!.y);
      expect(off.length).toBeGreaterThan(8);
      const mode = off.toSorted((a, c) => off.filter((x) => x === c).length - off.filter((x) => x === a).length)[0]!;
      // In every painted frame, within 4 px of its place on the block.
      expect(Math.max(...off.map((d) => Math.abs(d - mode))), `${p}: ${off.join(" ")}`).toBeLessThan(4);
    }
  }, 45_000);

  it("lets the wheel over a part with nothing to scroll scroll the page (B2-7)", async () => {
    await open("/invoices");
    const cell = (await page.locator("section.stats > .stat").first().boundingBox())!;
    await altClick(cell.x + 20, cell.y + 10);
    const field = o("[data-quick] textarea");
    await field.waitFor();
    await settled(o("[data-quick]"));
    const f = (await field.boundingBox())!;
    await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
    // The one-line field has nothing to scroll: the page scrolls.
    for (let i = 0; i < 3; i++) {
      await page.mouse.wheel(0, 100);
      await page.waitForTimeout(60);
    }
    await expect.poll(scrollY).toBeGreaterThan(100);
  });
});
