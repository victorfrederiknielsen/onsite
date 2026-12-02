// Scrolling with the overlay open (T-034), in a real Chrome with the fake
// agent. The page layer is in page space (ADR 0014), so:
// - B1: an outline moves with the page in the same painted frame. Chrome
//   scrolls on its compositor thread, so the check reads painted frames
//   from Chrome's screencast, not DOM boxes (those never show the lag).
// - B6: the outline of an element in a scroll area stays inside the area.
// - B12: the wheel over the thread does not scroll the page behind it.
// - B7, B8: after a scroll, the hover shows the element under the pointer,
//   and it does not glide while the page scrolls.

import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

/** A block that the test puts on the page, with a stamp, so the overlay can select it. Its colour is easy to find. */
const BLOCK = { left: 640, top: 520, width: 160, height: 90, rgb: [20, 60, 230] as const };

describe.skipIf(!chrome)("scrolling with the overlay open (real Chrome, fake agent)", () => {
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

  /** A new page at a route, with the overlay ready. */
  async function open(hash: string, viewport = { width: 1280, height: 860 }) {
    await page?.close();
    page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    await page.goto(`${app.url}/#${hash}`);
    await o("[data-dock]").waitFor();
    await page.waitForTimeout(300);
  }

  it("moves an outline with the page in the same painted frame (B1)", async () => {
    await open("/invoices");
    await page.evaluate((b) => {
      const el = document.createElement("div");
      el.setAttribute("data-onsite-src", "src/Block.tsx:1:1");
      el.style.cssText = `position:absolute;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;background:rgb(${b.rgb.join(",")});`;
      document.body.append(el);
    }, BLOCK);
    // Select the block: its outline and the quick chat show. Then rest the pointer on the page.
    await page.locator("[data-onsite-src='src/Block.tsx:1:1']").click({ modifiers: ["Alt"] });
    await o(".box.pinned").waitFor();
    await page.mouse.move(300, 760);
    await page.waitForTimeout(400);

    const cdp = await page.context().newCDPSession(page);
    const frames: string[] = [];
    cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number }) => {
      frames.push(f.data);
      void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.waitForTimeout(200);
    // A wheel tick: Chrome scrolls on its compositor thread, before any script runs.
    for (const dy of [40, 40, 40, 40, 40, 40, -40, -40, -40, -40, -40, -40]) {
      await page.mouse.wheel(0, dy);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(300);
    await cdp.send("Page.stopScreencast");

    // In each painted frame, down the block's middle column: the block's top, and the outline's top line above it.
    const reader = await browser.newPage();
    const rows = await reader.evaluate(
      async ([list, x, rgb]) => {
        const out: Array<{ block: number; line: number }> = [];
        const near = (d: Uint8ClampedArray, i: number, c: readonly number[]) =>
          Math.abs(d[i]! - c[0]!) + Math.abs(d[i + 1]! - c[1]!) + Math.abs(d[i + 2]! - c[2]!) < 40;
        // The overlay's mark colour, an orange: red high, green middle, blue low.
        const mark = (d: Uint8ClampedArray, i: number) =>
          d[i]! > 170 && d[i + 1]! > 70 && d[i + 1]! < 170 && d[i + 2]! < 90;
        for (const data of list) {
          const img = new Image();
          img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.width;
          c.height = img.height;
          const g = c.getContext("2d")!;
          g.drawImage(img, 0, 0);
          const d = g.getImageData(x, 0, 1, img.height).data;
          let block = -1;
          for (let y = 0; y < img.height && block < 0; y++) if (near(d, y * 4, rgb)) block = y;
          let line = -1;
          // The outline is 4 px around the block: its top line lies within 12 px above the block's top.
          if (block > 12) for (let y = block - 12; y <= block && line < 0; y++) if (mark(d, y * 4)) line = y;
          out.push({ block, line });
        }
        return out;
      },
      [frames, BLOCK.left + BLOCK.width / 2, BLOCK.rgb] as const,
    );
    await reader.close();
    // The frames where the block's top is in view, away from the edges.
    const seen = rows.filter((r) => r.block > 20 && r.block < 840);
    expect(seen.length).toBeGreaterThan(8);
    // The page did scroll: the block was painted at several heights.
    expect(new Set(seen.map((r) => r.block)).size).toBeGreaterThan(4);
    // In every painted frame, the outline sits at the same place on the block.
    const gaps = seen.map((r) => (r.line < 0 ? null : r.block - r.line));
    expect(gaps.filter((g) => g === null)).toEqual([]);
    expect(new Set(gaps).size, `gaps: ${gaps.join(" ")}`).toBe(1);
  });

  it("keeps the outline of an element in a scroll area inside the area (B6)", async () => {
    // At this width the team's table scrolls sideways in its .table-wrap.
    await open("/team", { width: 420, height: 800 });
    const wrapBox = () =>
      page.evaluate(() => {
        const w = document.querySelector(".table-wrap")!;
        const r = w.getBoundingClientRect();
        return {
          left: r.left + w.clientLeft,
          right: r.left + w.clientLeft + w.clientWidth,
          max: w.scrollWidth - w.clientWidth,
        };
      });
    const outline = () =>
      page.evaluate((h) => {
        const b = document.querySelector(h)!.shadowRoot!.querySelector<HTMLElement>(".box.pinned")!;
        const r = b.getBoundingClientRect();
        return { left: r.left, right: r.right, shows: !b.hidden && getComputedStyle(b).visibility !== "hidden" };
      }, HOST);
    const scrollTo = async (x: number) => {
      await page.evaluate((x) => {
        document.querySelector(".table-wrap")!.scrollLeft = x;
      }, x);
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    };
    const wrap = await wrapBox();
    expect(wrap.max).toBeGreaterThan(100);
    // Select the first cell of the first row: its outline reaches 4 px past the cell.
    await page
      .locator(".table-wrap tbody tr")
      .first()
      .locator("td")
      .first()
      .click({ modifiers: ["Alt"] });
    await o(".box.pinned").waitFor();
    // Half of the cell scrolls out of the area on the left: the outline stops at the area's edge.
    await scrollTo(60);
    let b = await outline();
    expect(b.shows).toBe(true);
    expect(b.left).toBeGreaterThanOrEqual(wrap.left - 0.5);
    expect(b.right).toBeLessThanOrEqual(wrap.right + 0.5);
    // The whole cell is out: no outline shows.
    await scrollTo(wrap.max);
    b = await outline();
    expect(b.shows).toBe(false);
    // Back: the whole outline shows again.
    await scrollTo(0);
    b = await outline();
    expect(b.shows).toBe(true);
    expect(b.left).toBeLessThan(wrap.left + 60);
  });

  it("keeps the wheel over the thread to the thread (B12)", async () => {
    await open("/invoices");
    const long = "This reply is long, so the thread scrolls. ".repeat(40);
    app.script({ steps: [{ text: long }], reply: long });
    await o("[data-dock]").click();
    await o("[data-panel] textarea").fill("Say a lot");
    await o("[data-panel] textarea").press("Control+Enter");
    // The run ends with the agent's reply in the thread.
    await expect
      .poll(
        async () => {
          const s = await route<ThreadState>(page, "GET", "state");
          return !s.running && s.entries.some((e) => e.who === "agent");
        },
        { timeout: 10_000 },
      )
      .toBe(true);
    const body = o("[data-panel] .body").first();
    await expect.poll(() => body.evaluate((b) => b.scrollHeight > b.clientHeight + 100)).toBe(true);
    const at = (await body.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    // The thread is at its end after the reply: the wheel goes on down, and the page must stay.
    for (let i = 0; i < 5; i++) {
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(40);
    }
    await page.waitForTimeout(200);
    expect(await scrollY()).toBe(0);
    // Up: the thread scrolls, the page stays.
    for (let i = 0; i < 5; i++) {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(40);
    }
    await page.waitForTimeout(200);
    expect(await scrollY()).toBe(0);
    expect(await body.evaluate((b) => b.scrollTop)).toBeLessThan(
      await body.evaluate((b) => b.scrollHeight - b.clientHeight),
    );
    // Over the page, the wheel scrolls the page.
    await page.mouse.move(450, 600);
    await page.mouse.wheel(0, 120);
    await expect.poll(scrollY).toBeGreaterThan(0);
  });

  it("hovers the element under a still pointer after a scroll, with no glide (B7, B8)", async () => {
    await open("/invoices");
    const amount = (await page.locator("section.stats > .stat:nth-child(1) strong").boundingBox())!;
    const x = amount.x + 30;
    const y = amount.y + amount.height / 2;
    await page.mouse.move(x, y);
    await page.keyboard.down("Alt");
    await page.mouse.move(x + 1, y);
    await o(".box.hover").waitFor();
    /** The stamp of the element under the pointer, and the stamp the hover box names. */
    const read = () =>
      page.evaluate(
        ([h, x, y]) => {
          const under =
            document.elementFromPoint(x, y)?.closest("[data-onsite-src]")?.getAttribute("data-onsite-src") ?? "";
          const box = document.querySelector(h)!.shadowRoot!.querySelector<HTMLElement>(".box.hover");
          const tag = box?.querySelector(".tag")?.textContent ?? "";
          return {
            under: under.split("/").pop()!,
            tag,
            transition: box ? getComputedStyle(box).transitionDuration : "",
          };
        },
        [HOST, x + 1, y] as const,
      );
    try {
      const seen: string[] = [];
      for (let i = 0; i < 5; i++) {
        await page.mouse.wheel(0, 60);
        // While the page scrolls, the hover box jumps: no transition.
        await page.waitForTimeout(40);
        const mid = await read();
        expect(mid.transition.split(",").every((t) => Number.parseFloat(t) === 0)).toBe(true);
        await page.waitForTimeout(80);
        const r = await read();
        seen.push(r.under);
        // The pointer never moved, but the page did: the hover names the element under it now.
        expect(r.tag).toContain(r.under.replace(/:\d+$/, ""));
      }
      expect(await scrollY()).toBeGreaterThan(200);
      // The scroll brought other elements under the pointer.
      expect(new Set(seen).size).toBeGreaterThan(1);
    } finally {
      await page.keyboard.up("Alt");
    }
  });
});
