// The panel updates in place while a run streams, in a real Chrome.
// A sampler in the page reads the thread's scroll on every animation
// frame. While the reply streams and the thread is at the bottom, it stays
// at the bottom on every frame. The panel and the spinner stay the same
// elements through the run. When the person scrolls up, the thread keeps
// their place through the rest of the run, and a click in the panel does
// not move it. The fake agent streams the reply; nothing leaves this machine.

import type { ScriptStep } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

/** One animation frame, as the sampler reads it. */
interface Sample {
  /** The thread's distance from the bottom, in pixels; null with no panel. */
  gap: number | null;
  top: number | null;
  /** A number per element, so a new element in the same place shows. */
  panel: number;
  spin: number;
}

describe.skipIf(!chrome)("the panel while a run streams (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const gate = async (name: string) => {
    for (let i = 0; i < 300 && !app.agent.waitsAt(name); i++) await sleep(50);
    expect(app.agent.waitsAt(name)).toBe(true);
  };
  const scrollTop = () =>
    page.evaluate(
      (h) => (document.querySelector(h)!.shadowRoot!.querySelector(".panel .body") as HTMLElement).scrollTop,
      HOST,
    );

  /** Starts a sampler in the page: it reads the panel on every animation frame. */
  const startSampling = () =>
    page.evaluate((h) => {
      const w = window as unknown as { __samples: Sample[]; __raf: number };
      const ids = new WeakMap<Element, number>();
      let next = 1;
      const id = (el: Element | null) => {
        if (!el) return 0;
        if (!ids.has(el)) ids.set(el, next++);
        return ids.get(el)!;
      };
      w.__samples = [];
      const tick = () => {
        const root = document.querySelector(h)!.shadowRoot!;
        const body = root.querySelector<HTMLElement>(".panel .body");
        w.__samples.push({
          gap: body ? body.scrollHeight - body.scrollTop - body.clientHeight : null,
          top: body ? body.scrollTop : null,
          panel: id(root.querySelector(".panel")),
          spin: id(root.querySelector(".panel [data-now] .spin")),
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

  it("keeps the thread at the bottom on every frame while a reply streams, and the person's place after a scroll", async () => {
    // A long reply in small pieces, with a step between them: the thread grows past the panel's height.
    const steps: ScriptStep[] = [];
    for (let i = 0; i < 12; i++) {
      steps.push({ text: `Paragraph ${i}: I look at the form and the heading to see what to change next. ` });
      steps.push({ wait: 60 });
      steps.push({ tool: "src_read", input: { path: FILE } });
      steps.push({ wait: 60 });
    }
    steps.push({ gate: "mid" });
    for (let i = 12; i < 20; i++) {
      steps.push({ text: `More text ${i}: I still read the components and their styles. ` });
      steps.push({ wait: 60 });
    }
    steps.push({
      tool: "src_edit",
      input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" },
    });
    steps.push({ gate: "end" });
    // No reply of its own: the streamed text stays the reply, so the thread stays long after the run.
    app.script({ steps });

    await o("[data-dock]").click();
    await o("[data-panel] textarea").fill("Make the heading clearer and tell me what you look at");
    await startSampling();
    await o("[data-send]").click();
    await gate("mid");
    await sleep(300);
    const streaming = (await stopSampling()).filter((s) => s.gap !== null);
    expect(streaming.length).toBeGreaterThan(30);
    // The thread grew past the panel: the run did scroll it.
    expect(Math.max(...streaming.map((s) => s.top ?? 0))).toBeGreaterThan(100);
    // At the bottom on every frame: Chrome may leave a part of a pixel.
    expect(streaming.filter((s) => s.gap! > 1)).toEqual([]);
    // One panel and one spinner, on the run's step line, through the run: nothing is built again. Once the
    // line shows, it stays on every frame.
    expect(new Set(streaming.map((s) => s.panel)).size).toBe(1);
    expect(new Set(streaming.map((s) => s.spin).filter(Boolean)).size).toBe(1);
    const shown = streaming.findIndex((s) => s.spin !== 0);
    expect(shown).toBeGreaterThanOrEqual(0);
    expect(streaming.slice(shown).filter((s) => s.spin === 0)).toEqual([]);

    // The person scrolls up to read. The run streams on, and their place holds.
    const bottom = await scrollTop();
    const box = (await o(".panel .body").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -200);
    for (let i = 0; i < 40 && (await scrollTop()) >= bottom; i++) await sleep(25);
    await sleep(300);
    const read = await scrollTop();
    expect(read).toBeLessThan(bottom);
    app.agent.open("mid");
    await gate("end");
    await sleep(200);
    expect(await scrollTop()).toBe(read);
    // A click in the panel does not move the thread.
    await o("[data-panel] [data-takes]").click();
    expect(await scrollTop()).toBe(read);
    // The run ends and its steps fold. The person read the steps, with the reply below them. The reply
    // stays in view: it moves up only where the folded steps leave no room above it. The thread
    // does not jump to the bottom.
    const reply = () =>
      page.evaluate((h) => {
        const root = document.querySelector(h)!.shadowRoot!;
        const b = root.querySelector(".panel .body") as HTMLElement;
        const r = root.querySelector(".panel .turn:last-child .reply")!.getBoundingClientRect();
        const top = r.top - b.getBoundingClientRect().top;
        return { top, view: b.clientHeight, gap: b.scrollHeight - b.scrollTop - b.clientHeight };
      }, HOST);
    const before = await reply();
    expect(before.top).toBeGreaterThan(0);
    expect(before.top).toBeLessThan(before.view);
    app.agent.open("end");
    for (let i = 0; i < 100 && (await route<ThreadState>(page, "GET", "state")).running.length; i++) await sleep(50);
    await sleep(300);
    const after = await reply();
    expect(after.top).toBeGreaterThanOrEqual(0);
    expect(after.top).toBeLessThan(after.view);
    expect(after.gap).toBeGreaterThan(1);
    expect(errors).toEqual([]);
  });
});
