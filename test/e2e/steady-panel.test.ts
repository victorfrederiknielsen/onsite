// The open panel keeps its header in place, in a real Chrome. A
// sampler in the page reads the panel on every animation frame. The header
// stays put when the list of asks gives way to the new ask's chat, while a
// run streams lines into the chat, when the ask's take bar appears under it,
// when the run ends and its steps fold, and when the person opens the ⋯
// menu and switches between the chat, Changes and Export. The panel opens
// at the corner where the person put the dock, even over the selected
// ask's frame, and the dock never moves by itself. The fake agent runs the
// ask; nothing leaves this machine.

import type { ScriptStep } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

/** One animation frame, as the sampler reads it. */
interface Sample {
  /** A number per panel element, so a new panel shows; 0 with no panel. */
  panel: number;
  /** The top edge of the panel's header, in pixels; null with no panel. */
  head: number | null;
  /**
   * The bottom edge of the thread's last turn, from the bottom edge of the thread's view; null with none. When
   * the run ends, the composer gets the refine chip's row and the view gets shorter.
   */
  turn: number | null;
  /** The run's one step line shows: the run works. */
  now: boolean;
  /** The take bar of the selected ask shows under the header. */
  bar: boolean;
  menu: boolean;
  /** The view over the thread: "Changes", "Export" or "". */
  view: string;
  dockLeft: number | null;
}

describe.skipIf(!chrome)("the open panel's place (real Chrome, fake agent)", () => {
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
  const idle = async () => {
    for (let i = 0; i < 200 && (await route<ThreadState>(page, "GET", "state")).running.length; i++) await sleep(50);
  };

  /** Starts a sampler in the page: it reads the panel and the dock on every animation frame. */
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
        const head = root.querySelector(".panel .head");
        const turns = root.querySelectorAll(".panel .turn");
        const last = turns[turns.length - 1];
        const menu = root.querySelector<HTMLElement>("[data-menu]");
        const dock = root.querySelector(".dock");
        w.__samples.push({
          panel: id(root.querySelector(".panel")),
          head: head ? Math.round(head.getBoundingClientRect().top * 10) / 10 : null,
          turn: last
            ? Math.round(
                (last.getBoundingClientRect().bottom -
                  root.querySelector(".panel .body")!.getBoundingClientRect().bottom) *
                  10,
              ) / 10
            : null,
          now: root.querySelector(".panel [data-now]") !== null,
          bar: root.querySelector("[data-takebar]") !== null,
          menu: Boolean(menu && !menu.hidden),
          view: root.querySelector(".panel .vhead h2")?.textContent ?? "",
          dockLeft: dock ? Math.round(dock.getBoundingClientRect().left) : null,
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

  it("keeps the header in place through a run, the take bar, the fold of the steps, the menu and the views", async () => {
    // Lines and steps in small pieces: the chat grows past the panel's height. Then a write: the take is ready.
    const steps: ScriptStep[] = [];
    for (let i = 0; i < 10; i++) {
      steps.push({ text: `Paragraph ${i}: I look at the form and the heading to see what to change next. ` });
      steps.push({ wait: 50 });
      steps.push({ tool: "src_read", input: { path: FILE } });
      steps.push({ wait: 50 });
    }
    steps.push({
      tool: "src_edit",
      input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" },
    });
    steps.push({ wait: 300 });
    steps.push({ gate: "end" });
    app.script({ steps, reply: "Done." });

    await o("[data-dock]").click();
    await o("[data-panel] textarea").fill("Make the heading clearer and tell me what you look at");
    await sleep(300);
    await startSampling();
    await o("[data-send]").click();
    await gate("end");
    await sleep(200);
    app.agent.open("end");
    await idle();
    await sleep(300);

    // The ⋯ menu opens over the panel. Changes, Back, Export and Escape switch the view in the same panel.
    await o("[data-panel] [data-menu-button]").click();
    await sleep(250);
    expect(await o("[data-panel]").count()).toBe(1);
    await o("[data-menu]")
      .getByRole("menuitem", { name: /Changes/ })
      .click();
    await sleep(300);
    await o("[data-back]").click();
    await sleep(300);
    await o("[data-panel] [data-menu-button]").click();
    await sleep(150);
    await o("[data-menu]")
      .getByRole("menuitem", { name: /Export/ })
      .click();
    await sleep(700);
    await page.keyboard.press("Escape");
    await sleep(300);
    const s = await stopSampling();

    // The run grew the chat, its steps showed as one line and folded into its activity line, the take bar came
    // under the header, and every view showed.
    expect(s.some((x) => x.now)).toBe(true);
    expect(s.at(-1)!.now).toBe(false);
    expect(await o("[data-panel] [data-activity]").count()).toBe(1);
    expect(s.some((x) => x.bar)).toBe(true);
    expect(await o("[data-panel] [data-takebar] [data-original]").count()).toBe(1);
    expect(s.some((x) => x.menu)).toBe(true);
    expect(new Set(s.map((x) => x.view))).toEqual(new Set(["", "Changes", "Export"]));
    // One panel on every frame, and its header at one place.
    expect(new Set(s.map((x) => x.panel))).toEqual(new Set([s[0]!.panel]));
    expect(new Set(s.map((x) => x.head))).toEqual(new Set([s[0]!.head]));
    // When the run ends and its steps fold, the end of the turn stays at the end of the thread's view.
    const fold = s.findIndex((x, i) => i > 0 && !x.now && s[i - 1]!.now);
    expect(fold).toBeGreaterThan(0);
    expect(Math.abs(s[fold]!.turn! - s[fold - 1]!.turn!)).toBeLessThan(2);
    expect(errors).toEqual([]);
  });

  it("opens the panel at the person's corner, over the selected ask's frame, and the dock never moves", async () => {
    await o("[data-panel] [data-close]").click();
    // The person keeps the dock at the top left. The panel there covers the frame of the heading, the selected
    // ask's. The panel never moves by itself to keep off it: only a drag or ⇧ + arrow keys move it.
    await o("[data-dock]").focus();
    await page.keyboard.press("Shift+ArrowUp");
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Shift+ArrowLeft");
    await sleep(400);
    const start = (await o("[data-dock]").boundingBox())!.x;
    expect(start).toBe(24);
    await startSampling();
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await sleep(400);
    const s = await stopSampling();
    // The dock stays at the top left on every frame, and the panel opens beside it. The pointer rests on the
    // dock after the click, and its hover grows it by 6 %: its left edge moves by a pixel or two, no more.
    expect(s.filter((x) => x.dockLeft === null || Math.abs(x.dockLeft - start) > 2)).toEqual([]);
    expect((await o("[data-panel]").boundingBox())!.x).toBeLessThan(100);
    expect(errors).toEqual([]);
  });
});
