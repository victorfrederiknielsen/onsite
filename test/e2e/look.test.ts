// A look in a real Chrome: the overlay draws the example app for the agent
// and posts the pictures. The window's picture is the window's size, holds
// none of Onsite's own UI, and matches what the person sees, also with the
// page scrolled. Nothing on the app's elements changes. The thread shows the
// pictures as thumbnails, and a click opens one in the full view. The fake
// agent works offline: nothing leaves this machine.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { jpegSize, type ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, context, HOST, launch, route, startApp, watchPage } from "./harness.ts";

describe.skipIf(!chrome)("a look at the page (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const state = () => route<ThreadState>(page, "GET", "state");
  const idle = async () => {
    for (let i = 0; i < 400 && (await state()).running.length > 0; i++) await sleep(50);
    expect((await state()).running).toEqual([]);
  };
  const dataUrl = (b: Buffer, type: string) => `data:${type};base64,${b.toString("base64")}`;

  /**
   * The mean difference of two pictures of the window, 0 to 255, in the
   * page: both drawn at one small size; `rect` in CSS pixels picks a part.
   */
  const differ = (
    a: string,
    b: string,
    view: { w: number; h: number },
    rect?: { x: number; y: number; w: number; h: number },
  ) =>
    page.evaluate(
      async ([a, b, view, rect]) => {
        const load = (src: string) =>
          new Promise<HTMLImageElement>((ok, no) => {
            const i = new Image();
            i.onload = () => ok(i);
            i.onerror = no;
            i.src = src;
          });
        const W = 400;
        const H = Math.round((W * view.h) / view.w);
        const pixels = (img: HTMLImageElement) => {
          const c = document.createElement("canvas");
          c.width = W;
          c.height = H;
          const g = c.getContext("2d")!;
          g.drawImage(img, 0, 0, W, H);
          return g.getImageData(0, 0, W, H).data;
        };
        const [pa, pb] = (await Promise.all([load(a), load(b)])).map(pixels);
        const r = rect ?? { x: 0, y: 0, w: view.w, h: view.h };
        const x0 = Math.floor((r.x / view.w) * W);
        const y0 = Math.floor((r.y / view.h) * H);
        const x1 = Math.ceil(((r.x + r.w) / view.w) * W);
        const y1 = Math.ceil(((r.y + r.h) / view.h) * H);
        let sum = 0;
        let n = 0;
        for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
          for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
            const i = (y * W + x) * 4;
            sum +=
              Math.abs(pa![i]! - pb![i]!) + Math.abs(pa![i + 1]! - pb![i + 1]!) + Math.abs(pa![i + 2]! - pb![i + 2]!);
            n += 3;
          }
        }
        return n ? sum / n : 0;
      },
      [a, b, view, rect ?? null] as const,
    );

  /** A picture of the window as Chrome draws it, with Onsite shown or hidden. */
  const screenshot = async (view: { w: number; h: number }, onsite: boolean) => {
    await page.evaluate(
      ([h, on]) => {
        (document.querySelector(h as string) as HTMLElement).style.visibility = on ? "" : "hidden";
      },
      [HOST, onsite] as const,
    );
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: view.w, height: view.h } });
    await page.evaluate((h) => {
      (document.querySelector(h) as HTMLElement).style.visibility = "";
    }, HOST);
    return dataUrl(png, "image/png");
  };

  beforeAll(async () => {
    app = await startApp({ looks: true });
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await watchPage(page);
    await page.goto(`${app.url}/#/invoices`);
    await page.waitForSelector("main h1");
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("draws the window at its size, without Onsite's UI, as the person sees it, and changes nothing in the app", async () => {
    // Scrolled, so a fixed or sticky part must stay where the person sees it.
    await page.evaluate(() => window.scrollTo(0, Math.min(240, document.documentElement.scrollHeight - innerHeight)));
    const view = await page.evaluate(() => ({
      w: document.documentElement.clientWidth,
      h: document.documentElement.clientHeight,
      y: scrollY,
    }));
    expect(view.y).toBeGreaterThan(0);
    const target = await page.evaluate(() => {
      const el = [...document.querySelectorAll("main [data-onsite-src]")].find((x) => {
        const r = x.getBoundingClientRect();
        return r.width > 40 && r.height > 16 && r.top > 0 && r.bottom < innerHeight && r.right < innerWidth - 400;
      })!;
      const r = el.getBoundingClientRect();
      return { src: el.getAttribute("data-onsite-src")!, w: r.width, h: r.height };
    });
    // From here on, record every change to the app's elements and every node added to or taken from the page.
    await page.evaluate(() => {
      const w = window as unknown as { __changed: string[]; __nodes: string[] };
      w.__changed = [];
      w.__nodes = [];
      new MutationObserver((ms) => {
        for (const m of ms) for (const n of [...m.addedNodes, ...m.removedNodes]) w.__nodes.push(n.nodeName);
      }).observe(document.documentElement, { childList: true });
      new MutationObserver((ms) => {
        for (const m of ms) for (const n of [...m.addedNodes, ...m.removedNodes]) w.__nodes.push(n.nodeName);
      }).observe(document.body, { childList: true });
    });
    const panel = (await o("[data-panel]").boundingBox())!;

    app.script({ steps: [{ tool: "page_look", input: {} }] });
    await route(page, "POST", "ask", { message: "Look", context: { ...context, selection: [{ src: target.src }] } });
    await idle();

    const s = await state();
    const steps = s.entries.find((e) => e.who === "person")!.steps!;
    expect(steps.map((x) => [x.tool, x.missed])).toEqual([
      ["page_look", undefined],
      ["page_look", undefined],
    ]);
    const call = app.agent.calls.at(-1)!;
    expect(call.ask.look?.images).toHaveLength(2);
    expect(call.results[0]!.result.images).toHaveLength(2);

    // The window's picture is the window's size; the close-up is the element at 2×, with a margin.
    const shots = steps[1]!.shots!;
    expect(shots.map((x) => x.kind)).toEqual(["page", "element"]);
    const file = (name: string) => readFileSync(join(app.root, ".onsite", "looks", name));
    const pageJpeg = file(shots[0]!.file);
    expect(jpegSize(pageJpeg)).toEqual({ w: view.w, h: view.h });
    const close = jpegSize(file(shots[1]!.file))!;
    expect(close.w).toBeGreaterThanOrEqual(Math.floor(2 * target.w));
    expect(close.h).toBeGreaterThanOrEqual(Math.floor(2 * target.h));

    // Nothing on the app's elements changed, and no node came or went in the page.
    const changed = await page.evaluate(() => (window as unknown as { __changed: string[] }).__changed);
    const nodes = await page.evaluate(() => (window as unknown as { __nodes: string[] }).__nodes);
    expect(changed).toEqual([]);
    expect(nodes).toEqual([]);

    // The picture is the page as Chrome draws it without Onsite, also scrolled,
    // and where the panel is, it shows the app, not the panel.
    const look = dataUrl(pageJpeg, "image/jpeg");
    const without = await screenshot(view, false);
    const withOnsite = await screenshot(view, true);
    expect(await differ(look, without, view)).toBeLessThan(10);
    const where = { x: panel.x, y: panel.y, w: panel.width, h: panel.height };
    const toApp = await differ(look, without, view, where);
    const toPanel = await differ(look, withOnsite, view, where);
    expect(toApp).toBeLessThan(10);
    expect(toPanel).toBeGreaterThan(toApp + 5);
    expect(errors).toEqual([]);
  });

  it("shows the pictures as thumbnails in the thread, and opens one in the full view", async () => {
    // The panel lists the asks: the ask's row opens its chat. After the run, its activity folds into one line: open it.
    await o("[data-asks] [data-ask] .aopen").first().click();
    await o("[data-run] [data-activity]").last().click();
    const thumbs = o(".step.look .shot");
    await thumbs.first().waitFor();
    expect(await thumbs.count()).toBe(4);
    const loaded = await o(".step.look .shot img")
      .first()
      .evaluate((img: HTMLImageElement) =>
        img.complete ? img.naturalWidth : new Promise<number>((ok) => (img.onload = () => ok(img.naturalWidth))),
      );
    expect(loaded).toBeGreaterThan(0);

    await thumbs.nth(1).click();
    const big = o("[data-lightbox] img");
    await big.waitFor();
    const size = await big.evaluate((img: HTMLImageElement) =>
      img.complete ? img.naturalWidth : new Promise<number>((ok) => (img.onload = () => ok(img.naturalWidth))),
    );
    expect(size).toBeGreaterThan(0);
    await expect(o("[data-lightbox] figcaption").textContent()).resolves.toContain("Element 1 · 2 of 2");
    await page.keyboard.press("ArrowLeft");
    await expect(o("[data-lightbox] figcaption").textContent()).resolves.toContain("The window · 1 of 2");
    // Escape closes the full view only: the panel stays open.
    await page.keyboard.press("Escape");
    await o("[data-lightbox]").waitFor({ state: "detached" });
    expect(await o("[data-panel]").count()).toBe(1);
  });

  it("draws a frame from another origin as a grey box marked not drawn, and tells the agent", async () => {
    // Test setup: a frame from another origin (localhost is not 127.0.0.1) at the top of the window.
    await page.evaluate(
      (url) => {
        window.scrollTo(0, 0);
        const f = document.createElement("iframe");
        f.src = url;
        f.style.cssText = "position:fixed;left:300px;top:100px;width:400px;height:240px;border:0;z-index:5;";
        document.body.append(f);
      },
      `${app.url.replace("127.0.0.1", "localhost")}/`,
    );
    await sleep(500);
    app.script({ steps: [] });
    await route(page, "POST", "ask", { message: "Look again", context });
    await idle();
    const call = app.agent.calls.at(-1)!;
    // The frame holds the app with its own overlay: only the top page answers.
    const top = await page.evaluate(() => [
      document.documentElement.clientWidth,
      document.documentElement.clientHeight,
    ]);
    expect(call.ask.look!.text).toContain(`${top[0]} × ${top[1]} CSS px`);
    expect(call.ask.look!.text).toContain(
      '1 part of the page could not be drawn: a frame from another origin. It shows as a grey box marked "not drawn".',
    );
    const s = await state();
    const shot = s.entries.filter((e) => e.who === "person").at(-1)!.steps![0]!.shots![0]!;
    // The box's middle is the box's grey, not the app's page behind it.
    const grey = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      const [r, gr, b] = g.getImageData(320, 110, 1, 1).data;
      return [r, gr, b];
    }, `/__onsite/looks/${shot.file}`);
    for (const v of grey) expect(Math.abs(v! - 216)).toBeLessThan(30);
  });

  it("waits for a page that still loads before it draws the start look", async () => {
    // Test setup: a loading skeleton that changes every 50 ms for 800 ms, then shows its content in green.
    await page.evaluate(() => {
      document.querySelectorAll("iframe").forEach((f) => {
        f.remove();
      });
      window.scrollTo(0, 0);
      const box = document.createElement("div");
      box.id = "skeleton";
      box.style.cssText = "position:fixed;left:40px;top:120px;width:300px;height:200px;z-index:5;background:#ccc;";
      document.body.append(box);
      let n = 0;
      const t = setInterval(() => {
        n++;
        box.textContent = `Loading ${n}`;
        if (n === 16) {
          clearInterval(t);
          box.textContent = "";
          box.style.background = "rgb(20, 160, 60)";
        }
      }, 50);
    });
    app.script({ steps: [] });
    await route(page, "POST", "ask", { message: "Look while it loads", context });
    await idle();
    const s = await state();
    const shot = s.entries.filter((e) => e.who === "person").at(-1)!.steps![0]!.shots![0]!;
    const color = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      const [r, gr, b] = g.getImageData(190, 220, 1, 1).data;
      return [r, gr, b];
    }, `/__onsite/looks/${shot.file}`);
    await page.evaluate(() => document.getElementById("skeleton")?.remove());
    // The picture shows the loaded content, not the skeleton.
    expect(Math.abs(color[0]! - 20)).toBeLessThan(40);
    expect(Math.abs(color[1]! - 160)).toBeLessThan(40);
    expect(Math.abs(color[2]! - 60)).toBeLessThan(40);
  });
});
