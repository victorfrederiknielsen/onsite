// The toast grows out of the dock, in a real Chrome. A sampler in
// the page reads the dock's logo and the toast's pill on every animation
// frame. The logo never moves while the dock stretches into the pill, the
// words show, and the pill folds back. A new toast changes the words in the
// pill that shows. The pointer on the pill keeps it, and Undo on the pill
// undoes a keep. Under reduced motion the pill only fades. A drag of the
// dock folds the pill at once; at a left anchor the pill grows to the right.
// The panel or a resize in the middle of the growth does not cut it short,
// and the pill keeps off the selected element and the quick chat.
// The fake agent runs the ask; nothing leaves this machine.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, clickLabel, HOST, launch, route, settled, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** One animation frame, as the sampler reads it. */
interface Sample {
  t: number;
  logo: Rect | null;
  dock: Rect | null;
  pill: (Rect & { id: number; opacity: number; words: number; text: string }) | null;
  /** The dock shows its own circle: no pill covers it. */
  circle: boolean;
  /** The badge on the dock shows. */
  badge: boolean;
  /** The ⋯ beside the dock shows. */
  more: boolean;
  /** The panel is on the page. */
  panel: boolean;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The area that two boxes share. */
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

describe.skipIf(!chrome)("the toast grows out of the dock (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const disk = () => readFileSync(join(app.root, FILE), "utf8");
  const h1 = (text: string) => page.waitForFunction((t) => document.querySelector("h1")?.textContent === t, text);
  const idle = () =>
    expect
      .poll(async () => (await route<ThreadState>(page, "GET", "state")).running.length, { timeout: 10_000 })
      .toBe(0);
  const words = () => o(".dockpill .toast").textContent();

  /** Pins a comment on an element from the quick chat: Onsite says so in a toast. */
  const pin = async (sel: string, text: string) => {
    await page.click(sel, { modifiers: ["Alt"] });
    await o("[data-quick]").waitFor();
    await settled(o("[data-quick]"));
    await o("[data-quick] textarea").fill(text);
    await o("[data-quick] textarea").press("Alt+Enter");
    await expect.poll(() => o("[data-quick]").count()).toBe(0);
  };

  /** Starts a sampler in the page: it reads the dock, its logo and the pill on every animation frame. */
  const startSampling = () =>
    page.evaluate((h) => {
      const w = window as unknown as { __samples: Sample[]; __raf: number };
      const ids = new WeakMap<Element, number>();
      let next = 1;
      const id = (el: Element) => {
        if (!ids.has(el)) ids.set(el, next++);
        return ids.get(el)!;
      };
      const rect = (el: Element | null | undefined): Rect | null => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      };
      const shows = (el: Element | null) => Boolean(el && getComputedStyle(el).visibility === "visible");
      w.__samples = [];
      const tick = () => {
        const root = document.querySelector(h)!.shadowRoot!;
        const dock = root.querySelector(".dock");
        const pill = root.querySelector(".dockpill");
        const toast = pill?.querySelector(".toast");
        const more = root.querySelector<HTMLElement>(".dockmore");
        w.__samples.push({
          t: performance.now(),
          logo: rect(dock?.querySelector("svg")),
          dock: rect(dock),
          pill: pill
            ? {
                ...rect(pill)!,
                id: id(pill),
                opacity: Number(getComputedStyle(pill).opacity),
                words: toast ? Number(getComputedStyle(toast).opacity) : 0,
                text: toast?.textContent ?? "",
              }
            : null,
          circle: !root.querySelector(".mover")!.hasAttribute("data-pill"),
          badge: shows(root.querySelector(".dock .badge")),
          more: Boolean(more && shows(more) && Number(getComputedStyle(more).opacity) > 0),
          panel: root.querySelector(".panel") !== null,
        });
        w.__raf = requestAnimationFrame(tick);
      };
      w.__raf = requestAnimationFrame(tick);
    }, HOST);
  const stopSampling = () =>
    page.evaluate(() => {
      const w = window as unknown as { __samples: Sample[]; __raf: number };
      cancelAnimationFrame(w.__raf);
      return w.__samples;
    });

  /** The logo never moved: the same box on every frame. */
  const steadyLogo = (samples: Sample[]) => {
    const first = samples.find((s) => s.logo)?.logo;
    expect(first).toBeTruthy();
    for (const s of samples) {
      expect(s.logo, "the dock is on the page").not.toBeNull();
      expect(Math.abs(s.logo!.left - first!.left), `logo x at ${Math.round(s.t)}`).toBeLessThan(0.01);
      expect(Math.abs(s.logo!.top - first!.top), `logo y at ${Math.round(s.t)}`).toBeLessThan(0.01);
      expect(Math.abs(s.logo!.width - first!.width), `logo size at ${Math.round(s.t)}`).toBeLessThan(0.01);
    }
  };

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    page.on("console", (m) => {
      // The example app has no favicon: the browser's own request for it is not the app's error.
      if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico"))
        errors.push(`${m.text()} ${m.location().url}`);
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("grows the pill out of the dock and folds it back, and the logo never moves", async () => {
    await startSampling();
    await pin("h1", "Make this friendlier");
    await expect.poll(words).toBe("Comment 1 pinned · it starts no run");
    await sleep(500);
    // The words fit on one line beside the logo: nothing of them is cut.
    const fit = await o(".dockpill .toast > span").evaluate((el, h) => {
      const dock = document.querySelector(h)!.shadowRoot!.querySelector(".dock")!.getBoundingClientRect();
      return { whole: el.scrollWidth <= el.clientWidth, beside: el.getBoundingClientRect().right <= dock.left };
    }, HOST);
    expect(fit).toEqual({ whole: true, beside: true });
    // The toast lasts 4 s, then the pill folds back into the dock and goes.
    await expect.poll(() => o(".dockpill").count(), { timeout: 8000 }).toBe(0);
    await sleep(100);
    const samples = await stopSampling();
    steadyLogo(samples);

    const shown = samples.filter((s) => s.pill);
    expect(shown.length).toBeGreaterThan(20);
    expect(new Set(shown.map((s) => s.pill!.id)).size, "one pill").toBe(1);
    const dock = shown[0]!.dock!;
    const widths = shown.map((s) => s.pill!.width);
    const widest = Math.max(...widths);
    // At the bottom right, the pill grows to the left. Its right end stays at the dock's right edge on every frame.
    for (const s of shown) {
      expect(Math.abs(s.pill!.right - dock.right), `right end at ${Math.round(s.t)}`).toBeLessThan(0.6);
      expect(s.pill!.left).toBeGreaterThanOrEqual(24);
      expect(s.pill!.height).toBeCloseTo(48, 0);
    }
    expect(widest).toBeGreaterThan(200);
    // It starts as the dock's circle and grows; the words come in after it starts.
    expect(widths[0]).toBeLessThan(80);
    expect(shown[0]!.pill!.words).toBeLessThan(0.2);
    const full = shown.findIndex((s) => s.pill!.width >= widest - 0.5);
    for (let i = 1; i <= full; i++) expect(widths[i]!).toBeGreaterThanOrEqual(widths[i - 1]! - 0.01);
    expect(shown[full]!.t - shown[0]!.t, "the growth takes about 260 ms").toBeLessThan(600);
    expect(shown.some((s) => s.pill!.words === 1)).toBe(true);
    // It stays about 4 s, then the words fade and the width folds back to the dock's.
    const last = shown.at(-1)!;
    expect(last.t - shown[0]!.t).toBeGreaterThan(3900);
    expect(last.pill!.width).toBeLessThan(60);
    const fold = shown.slice(shown.findLastIndex((s) => s.pill!.width >= widest - 0.5));
    for (let i = 1; i < fold.length; i++)
      expect(fold[i]!.pill!.width).toBeLessThanOrEqual(fold[i - 1]!.pill!.width + 0.01);
    // While the pill shows, the dock lends it its circle and the ⋯ stays away; after it, the dock is round again.
    for (const s of shown) expect(s.more, `⋯ at ${Math.round(s.t)}`).toBe(false);
    expect(samples.at(-1)!.circle).toBe(true);
    expect(samples.at(-1)!.pill).toBeNull();
    expect(errors).toEqual([]);
  });

  it("gives new words to the pill that shows, keeps it under the pointer, and undoes a keep from it", async () => {
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
      ],
      reply: "Done.",
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick]").waitFor();
    await settled(o("[data-quick]"));
    await o("[data-quick] textarea").fill("Make the heading clearer");
    await o("[data-quick] [data-send]").click();
    await h1("Add a customer");
    await idle();
    // One take waits: the dock's badge counts it.
    await expect.poll(() => o(".dock .badge").textContent()).toBe("1");
    // No card covers the lead paragraph: only the new ask's label shows.
    expect(await o(".tcard").count()).toBe(0);

    await startSampling();
    await pin("p.lead", "Shorter, please");
    await expect.poll(words).toBe("Comment 2 pinned · it starts no run");
    // Keep the take from the take bar in its chat, and close the chat: the new toast takes the pill that shows,
    // with Undo.
    await clickLabel(o(".flabel"));
    await o("[data-takebar] [data-keep]").click();
    await o("[data-close]").click();
    await expect.poll(disk).toContain("<h1>Add a customer</h1>");
    await expect.poll(words).toMatch(/^Kept Take 1/);
    await sleep(400);
    const samples = await stopSampling();
    steadyLogo(samples);
    const shown = samples.filter((s) => s.pill);
    // One pill from the comment's toast to the keep's: it did not fold in between, and it grew to the longer words.
    expect(new Set(shown.map((s) => s.pill!.id)).size).toBe(1);
    const grown = shown.findIndex((s) => s.pill!.width > 150);
    for (const s of shown.slice(grown)) expect(s.pill!.width, `width at ${Math.round(s.t)}`).toBeGreaterThan(150);
    const comment = shown.find((s) => s.pill!.text.startsWith("Comment 2"))!.pill!.width;
    const kept = shown.at(-1)!.pill!;
    expect(kept.text).toMatch(/^Kept Take 1.*Undo$/);
    expect(kept.width).not.toBeCloseTo(comment, 0);
    // The badge hides while the pill shows; it showed before.
    expect(samples[0]!.badge).toBe(true);
    for (const s of shown.filter((x) => !x.circle)) expect(s.badge, `badge at ${Math.round(s.t)}`).toBe(false);

    // The pointer on the pill keeps it past its 4 s.
    await o(".dockpill .toast > span").hover();
    await sleep(4600);
    expect(await words()).toMatch(/^Kept Take 1/);
    expect(await o(".mover[data-pill]").count()).toBe(1);
    // The pointer on the logo: the dock's tooltip and its ⋯ do not show over the pill.
    await o("[data-dock]").hover();
    await sleep(800);
    expect(await o(".tip").isVisible()).toBe(false);
    expect(await o(".dockmore").evaluate((el) => getComputedStyle(el).visibility)).toBe("hidden");

    // Undo on the pill undoes the keep, and the pill says so.
    await o(".dockpill").getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(disk).toContain("<h1>New customer</h1>");
    await expect.poll(words).toMatch(/^Undone: /);
    // A click on the pill's logo does what a click on the dock does: the panel opens. The pill does not cover it.
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await sleep(500);
    const panel = (await o("[data-panel]").boundingBox())!;
    const pill = await o(".dockpill").boundingBox();
    if (pill) {
      const apart =
        pill.x >= panel.x + panel.width ||
        pill.x + pill.width <= panel.x ||
        pill.y >= panel.y + panel.height ||
        pill.y + pill.height <= panel.y;
      expect(apart, "the pill does not cover the panel").toBe(true);
    }
    await o("[data-dock]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
    expect(errors).toEqual([]);
  }, 40_000);

  it("fades the pill in and out at its width under reduced motion", async () => {
    // The pointer leaves the dock: the toast that it held goes.
    await page.mouse.move(600, 300);
    await expect.poll(() => o(".dockpill").count(), { timeout: 8000 }).toBe(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await startSampling();
    await pin("h1", "Calmer, please");
    await expect.poll(words).toBe("Comment 3 pinned · it starts no run");
    await expect.poll(() => o(".dockpill").count(), { timeout: 8000 }).toBe(0);
    const samples = await stopSampling();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    steadyLogo(samples);
    const shown = samples.filter((s) => s.pill);
    expect(shown.length).toBeGreaterThan(20);
    // No width change: the pill shows at its width from its first frame to its last, and fades.
    for (const s of shown) expect(Math.abs(s.pill!.width - shown[0]!.pill!.width)).toBeLessThan(0.01);
    expect(shown[0]!.pill!.width).toBeGreaterThan(200);
    expect(shown[0]!.pill!.opacity).toBeLessThan(0.5);
    expect(shown.some((s) => s.pill!.opacity === 1)).toBe(true);
    expect(shown.at(-1)!.pill!.opacity).toBeLessThan(0.5);
    expect(samples.at(-1)!.circle).toBe(true);
  });

  it("wraps a long message to two lines and ends it with …, with the whole text for screen readers", async () => {
    await expect.poll(() => o(".dockpill").count(), { timeout: 8000 }).toBe(0);
    const long =
      "The comment could not be pinned because the element changed while you typed, and Onsite could not find it again on the page. Select the element again, then pin the comment once more.";
    // The route refuses the pin with a long message, and the overlay shows it as a toast.
    await page.route("**/__onsite/comment", (r) =>
      r.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "bad_request", message: long } }),
      }),
    );
    try {
      await page.setViewportSize({ width: 390, height: 760 });
      await page.click("h1", { modifiers: ["Alt"] });
      await o("[data-quick]").waitFor();
      await settled(o("[data-quick]"));
      await o("[data-quick] textarea").fill("Pin me");
      await o("[data-quick] textarea").press("Alt+Enter");
      await expect.poll(words).toBe(long);
      await sleep(500);
      // At most the viewport's width less the edge gaps.
      const pill = (await o(".dockpill").boundingBox())!;
      expect(pill.x).toBe(24);
      expect(pill.x + pill.width).toBe(390 - 24);
      // Two lines: the pill grows taller, centred on the dock.
      const dock = (await o("[data-dock]").boundingBox())!;
      expect(pill.height).toBeGreaterThan(48);
      expect(pill.height).toBeLessThanOrEqual(72);
      expect(pill.y + pill.height / 2).toBeCloseTo(dock.y + dock.height / 2, 0);
      // The text shows two lines and ends with "…". The toast holds the whole text, for screen readers.
      const text = await o(".dockpill .toast > span").evaluate((el) => ({
        lines: Math.round(el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight)),
        more: el.scrollHeight > el.clientHeight + 1,
        clamp: getComputedStyle(el).webkitLineClamp,
      }));
      expect(text).toEqual({ lines: 2, more: true, clamp: "2" });
      expect(await o(".dockpill .toast").getAttribute("role")).toBe("status");
    } finally {
      await page.unroute("**/__onsite/comment");
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1280, height: 860 });
    }
    // The browser logs the refused pin's answer: that error is this test's own.
    const refused = errors.filter((e) => e.includes("status of 400") && e.includes("/__onsite/comment"));
    expect(refused).toHaveLength(1);
    errors.splice(errors.indexOf(refused[0]!), 1);
    expect(errors).toEqual([]);
  });

  it("folds the pill at once when the dock is dragged, and grows it to the right at a left anchor", async () => {
    await expect.poll(() => o(".dockpill").count(), { timeout: 8000 }).toBe(0);
    await pin("h1", "One more");
    await expect.poll(words).toBe("Comment 4 pinned · it starts no run");
    await sleep(400);
    const dock = (await o("[data-dock]").boundingBox())!;
    await startSampling();
    await page.mouse.move(dock.x + 24, dock.y + 24);
    await page.mouse.down();
    await page.mouse.move(dock.x - 20, dock.y + 24);
    // The pill is gone in the frame after the drag starts.
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    expect(await o(".dockpill").count()).toBe(0);
    for (let x = dock.x - 20; x > 60; x -= 120) await page.mouse.move(x, dock.y + 24);
    await page.mouse.move(40, dock.y + 24);
    await page.mouse.up();
    // After the snap, the toast still shows: the pill grows again, to the right of the dock at the bottom left.
    await o(".dockpill").waitFor();
    await sleep(500);
    const samples = await stopSampling();
    const left = (await o("[data-dock]").boundingBox())!;
    expect(left.x).toBe(24);
    const pill = (await o(".dockpill").boundingBox())!;
    expect(Math.abs(pill.x - left.x)).toBeLessThan(0.6);
    expect(pill.width).toBeGreaterThan(200);
    expect(await o(".dockpill").getAttribute("data-side")).toBe("right");
    // The words sit to the right of the logo.
    const text = (await o(".dockpill .toast > span").boundingBox())!;
    expect(text.x).toBeGreaterThan(left.x + 40);
    // No frame showed the pill away from the dock during the drag.
    for (const s of samples.filter((x) => x.pill && x.dock)) {
      const end = s.pill!.left < s.dock!.left ? s.pill!.right - s.dock!.right : s.pill!.left - s.dock!.left;
      expect(Math.abs(end), `pill end at ${Math.round(s.t)}`).toBeLessThan(0.6);
    }
    expect(errors).toEqual([]);
  });

  // ─── The pill holds its growth ─────────────────────────────────────

  /** A fresh page at this size, with the dock at this anchor and the panel closed. */
  const fresh = async (dock: string, width = 1280, height = 860) => {
    await page.setViewportSize({ width, height });
    await route(page, "POST", "prefs", { dock });
    // The tab keeps the panel open and the dock's anchor over a reload.
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
    await sleep(300);
  };

  /** The server refuses every pin with this message: the overlay says it in a toast, and the quick chat stays. */
  const refuse = (message: string) =>
    page.route("**/__onsite/comment", (r) =>
      r.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "bad_request", message } }),
      }),
    );

  /** Selects an app element with an Alt-click on its middle, and types in the quick chat. The pointer leaves the element after it. */
  const select = async (sel: string) => {
    const b = (await page.locator(sel).first().boundingBox())!;
    await page.keyboard.down("Alt");
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.keyboard.up("Alt");
    await o("[data-quick]").waitFor();
    await settled(o("[data-quick]"));
    await o("[data-quick] textarea").fill("Pin me");
    await page.mouse.move(b.x + b.width / 2, 400);
    return b;
  };

  /** The browser logs each refused pin's answer: those errors are the test's own. */
  const dropRefused = () => {
    for (let i = errors.length - 1; i >= 0; i--)
      if (errors[i]!.includes("status of 400") && errors[i]!.includes("/__onsite/comment")) errors.splice(i, 1);
  };

  /**
   * The pill's width and its words never jump: from one frame to the next,
   * the width changes by at most one frame's growth, and the words' opacity
   * never rises by more than half. A frame that came late, under load, is
   * not counted.
   */
  const smooth = (samples: Sample[]) => {
    let grew = 0;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1]!.pill;
      const b = samples[i]!.pill;
      if (!a || !b || a.id !== b.id || samples[i]!.t - samples[i - 1]!.t > 25) continue;
      const at = `at ${Math.round(samples[i]!.t - samples[0]!.t)} ms`;
      expect(Math.abs(b.width - a.width), `width step ${at}`).toBeLessThanOrEqual(70);
      expect(b.words - a.words, `words step ${at}`).toBeLessThanOrEqual(0.5);
      grew++;
    }
    expect(grew).toBeGreaterThan(10);
  };

  it("goes on with its growth when the panel opens or the window resizes in the middle of it", async () => {
    await fresh("bottom-right");
    await refuse("Could not pin: the element moved");
    try {
      await select("h1");
      const dock = (await o("[data-dock]").boundingBox())!;
      await startSampling();
      await o("[data-quick] textarea").press("Alt+Enter");
      await o(".dockpill").waitFor();
      await sleep(30);
      // The panel opens while the pill grows: the pill grows on to its box, and its words fade in.
      await page.mouse.click(dock.x + 24, dock.y + 24);
      await o("[data-panel]").waitFor();
      await sleep(500);
      let samples = await stopSampling();
      smooth(samples);
      const open = samples.findIndex((s) => s.panel);
      const widest = Math.max(...samples.map((s) => s.pill?.width ?? 0));
      expect(samples[open]!.pill!.width, "the panel opened in the middle of the growth").toBeLessThan(widest - 20);
      expect(samples[open]!.pill!.words).toBeLessThan(1);
      expect(samples.at(-1)!.pill!.words).toBe(1);

      // The window gets narrow while the pill grows: the words wrap, and the pill grows on to its new box.
      await fresh("bottom-right");
      await select("h1");
      await startSampling();
      await o("[data-quick] textarea").press("Alt+Enter");
      await o(".dockpill").waitFor();
      await sleep(40);
      await page.setViewportSize({ width: 300, height: 760 });
      await sleep(500);
      samples = await stopSampling();
      smooth(samples);
      const last = samples.at(-1)!.pill!;
      expect(last.width).toBeCloseTo(300 - 2 * 24, 0);
      expect(last.height).toBeGreaterThan(48);
      expect(last.words).toBe(1);
    } finally {
      await page.unroute("**/__onsite/comment");
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1280, height: 860 });
    }
    dropRefused();
    expect(errors).toEqual([]);
  });

  it("keeps off the selected element and the quick chat, and grows from a centre dock to the side with room", async () => {
    const long =
      "The comment could not be pinned because the element changed while you typed, and Onsite could not find it again on the page. Select the element again, then pin the comment once more.";
    await fresh("top-left");
    await refuse(long);
    try {
      // At the top left, the search field and the quick chat under it lie on the dock's row.
      const field = await select("input[type=search], header input");
      await o("[data-quick] textarea").press("Alt+Enter");
      await expect.poll(() => o(".dockpill .toast").textContent()).toBe(long);
      await sleep(500);
      let pill = (await o(".dockpill").boundingBox())!;
      let quick = (await o("[data-quick]").boundingBox())!;
      expect(overlap(pill, field), "over the selected field").toBe(0);
      expect(overlap(pill, (await o(".pinno").boundingBox())!), "over the selection's number").toBe(0);
      expect(overlap(pill, quick), "over the quick chat").toBe(0);
      expect(pill.x).toBe(24);
      // The words wrap to two lines at that width and end with "…", and they are not too narrow to read.
      const text = await o(".dockpill .toast > span").evaluate((el) => ({
        width: el.getBoundingClientRect().width,
        more: el.scrollHeight > el.clientHeight + 1,
      }));
      expect(text.more).toBe(true);
      expect(text.width).toBeGreaterThan(150);
      await page.keyboard.press("Escape");
      await page.unroute("**/__onsite/comment");

      // A centre dock with a selection on its right: the pill grows to the left, on one line.
      await fresh("top-center");
      await refuse("Could not pin: the element moved");
      const key = await select("kbd");
      await o("[data-quick] textarea").press("Alt+Enter");
      await expect.poll(() => o(".dockpill .toast").textContent()).toBe("Could not pin: the element moved");
      await sleep(500);
      pill = (await o(".dockpill").boundingBox())!;
      quick = (await o("[data-quick]").boundingBox())!;
      const dock = (await o("[data-dock]").boundingBox())!;
      expect(await o(".dockpill").getAttribute("data-side")).toBe("left");
      expect(Math.abs(pill.x + pill.width - (dock.x + dock.width))).toBeLessThan(0.6);
      expect(pill.height).toBeCloseTo(48, 0);
      expect(overlap(pill, key)).toBe(0);
      expect(overlap(pill, quick)).toBe(0);
    } finally {
      await page.unroute("**/__onsite/comment");
      await page.keyboard.press("Escape");
      await route(page, "POST", "prefs", { dock: null });
    }
    dropRefused();
    expect(errors).toEqual([]);
  });
});
