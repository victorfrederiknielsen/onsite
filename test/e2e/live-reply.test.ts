// The live reply and the panel's small edges, in a real Chrome. The
// reply streams in the final reply's paragraphs and list lines, so the end
// of the run moves no line. A wheel scroll during the glide to a new ask
// stops the glide. An ask from a preset or from a take's card glides into
// view as an ask from Send does. Escape closes the panel and puts the focus
// on the dock. In a short window, Export with the take bar leaves the
// composer room. The fake agent works offline: nothing leaves this machine.

import type { ScriptStep } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";
const META = process.platform === "darwin" ? "Meta" : "Control";

describe.skipIf(!chrome)("the live reply and the panel's edges (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const state = () => route<ThreadState>(page, "GET", "state");
  const gate = async (name: string) => {
    for (let i = 0; i < 300 && !app.agent.waitsAt(name); i++) await sleep(50);
    expect(app.agent.waitsAt(name)).toBe(true);
  };
  const idle = async () => {
    for (let i = 0; i < 300 && (await state()).running.length; i++) await sleep(50);
    expect((await state()).running.length).toBeFalsy();
  };
  /** Sends an ask from the panel's composer, as ⌘↵ does. */
  const send = async (text: string) => {
    await o("[data-panel] textarea").fill(text);
    await o("[data-panel] textarea").press(`${META}+Enter`);
  };
  const ask = async (text: string, steps: ScriptStep[]) => {
    app.script({ steps });
    await send(text);
    await idle();
    await sleep(300);
  };
  const scroll = () =>
    page.evaluate((h) => {
      const b = document.querySelector(h)!.shadowRoot!.querySelector(".panel .body") as HTMLElement;
      return { top: b.scrollTop, gap: b.scrollHeight - b.scrollTop - b.clientHeight };
    }, HOST);
  const scrollBy = (dy: number) =>
    page.evaluate(
      ([h, dy]) => {
        const b = document.querySelector(h as string)!.shadowRoot!.querySelector(".panel .body") as HTMLElement;
        b.scrollTop += dy as number;
      },
      [HOST, dy] as const,
    );
  const scrollTo = (to: number | "bottom") =>
    page.evaluate(
      ([h, to]) => {
        const b = document.querySelector(h as string)!.shadowRoot!.querySelector(".panel .body") as HTMLElement;
        b.scrollTop = to === "bottom" ? b.scrollHeight : (to as number);
      },
      [HOST, to] as const,
    );
  /** The top of the first line in the thread that holds `needle`, in the viewport. */
  const lineTop = (needle: string) =>
    page.evaluate(
      ([h, n]) => {
        const body = document.querySelector(h as string)!.shadowRoot!.querySelector(".panel .body")!;
        const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
          const i = t.data.indexOf(n as string);
          if (i < 0) continue;
          const r = document.createRange();
          r.setStart(t, i);
          r.setEnd(t, i + (n as string).length);
          return r.getBoundingClientRect().top;
        }
        return null;
      },
      [HOST, needle] as const,
    );
  const box = async (sel: string) => (await o(sel).first().boundingBox())!;
  /** True when the newest ask is inside the thread's view. */
  const askInView = async () => {
    const body = await box(".panel .body");
    const a = await box(".panel .turn:last-child .ask");
    return a.y >= body.y && a.y + a.height <= body.y + body.height;
  };

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("streams paragraphs and list lines, and the end of the run moves no line of the reply, at the bottom and scrolled up", async () => {
    // The first ask makes a take, so the later messages go on in its chat. An ask with no take would end there.
    await ask("Tell me about the form", [
      { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
      { text: `About the form. ${"It has four fields and two buttons. ".repeat(14)}` },
    ]);
    for (const [run, steps] of [
      [1, 0],
      [2, 6],
    ] as const) {
      const para = (n: number) => `R${run} Paragraph ${n}: ${"words that make a line of the reply ".repeat(4)}`;
      const text = `${para(1)}\n\n${para(2)}\n\n${para(3)}\n\n- item one\n- item two\n\n${para(4)}\n\n${para(5)}`;
      const script: ScriptStep[] = [];
      for (let i = 0; i < steps; i++) script.push({ tool: "src_read", input: { path: FILE } });
      script.push({ text }, { gate: `md${run}` });
      app.script({ steps: script });
      await scrollTo("bottom");
      await send(`Write paragraphs, run ${run}`);
      await gate(`md${run}`);
      await sleep(400);
      // While it streams, the reply has its paragraphs and its list's lines.
      const live = await page.evaluate((h) => {
        const ps = [...document.querySelector(h)!.shadowRoot!.querySelectorAll(".panel [data-live] p")];
        return { texts: ps.map((p) => p.textContent ?? ""), space: ps[0] ? getComputedStyle(ps[0]).whiteSpace : "" };
      }, HOST);
      expect(live.texts).toHaveLength(6);
      expect(live.texts[3]).toBe("- item one\n- item two");
      expect(live.space).toBe("pre-wrap");
      const needles = [1, 3, 5].map((n) => `R${run} Paragraph ${n}:`);
      if (steps) {
        // The reader scrolls up to the first paragraph, with the steps above it.
        const body = await box(".panel .body");
        await scrollBy((await lineTop(needles[0]!))! - (body.y + body.height * 0.3));
        await sleep(200);
        expect((await scroll()).gap).toBeGreaterThan(24);
      } else expect((await scroll()).gap).toBeLessThanOrEqual(1);
      /**
       * Each line's place: in the view while the reader reads further up; else from the reply's top. At the
       * bottom the thread follows its end, where the take's message fills in when the run ends.
       */
      const places = async () => {
        const from = steps ? 0 : (await box(`.panel .turn:last-child .reply`)).y;
        return Promise.all(needles.map(async (n) => (await lineTop(n))! - from));
      };
      const before = await places();
      app.agent.open(`md${run}`);
      await idle();
      await sleep(300);
      expect(await o(".panel [data-live]").count()).toBe(0);
      const after = await places();
      // Before the fix, the Markdown reply was up to 103 px taller: paragraph 1 moved 103 px up at the bottom.
      for (const [i, y] of after.entries()) expect(Math.abs(y - before[i]!), needles[i]).toBeLessThan(8);
      if (!steps) expect((await scroll()).gap).toBeLessThanOrEqual(1);
    }
  });

  it("stops the glide to a new ask when the person scrolls with the wheel", async () => {
    // Enough thread above the new ask for a long glide.
    for (const part of [1, 2, 3])
      await ask(`Tell me more, part ${part}`, [
        { text: `Part ${part}. ${"Each field has a label above it. ".repeat(40)}` },
      ]);
    await scrollTo(0);
    await sleep(200);
    const body = await box(".panel .body");
    await page.mouse.move(body.x + body.width / 2, body.y + body.height / 2);
    // A sampler reads the thread's scroll on every frame, and the time of the first wheel tick.
    await page.evaluate((h) => {
      const b = document.querySelector(h)!.shadowRoot!.querySelector(".panel .body") as HTMLElement;
      const w = window as unknown as { __tops: Array<[number, number]>; __wheel: number; __stop: boolean };
      w.__tops = [];
      w.__wheel = 0;
      w.__stop = false;
      b.addEventListener("wheel", () => {
        w.__wheel ||= performance.now();
      });
      const tick = (now: number) => {
        if (w.__stop) return;
        w.__tops.push([now, b.scrollTop]);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, HOST);
    app.script({ steps: [{ text: "On it. " }, { gate: "glide" }] });
    await send("An ask, sent while I read the top of the thread");
    // The glide starts: the thread leaves its top. Then the wheel goes up.
    for (let i = 0; i < 100 && (await scroll()).top === 0; i++) await sleep(5);
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel(0, -120);
      await sleep(16);
    }
    await sleep(600);
    await gate("glide");
    const { tops, wheel } = await page.evaluate(() => {
      const w = window as unknown as { __tops: Array<[number, number]>; __wheel: number; __stop: boolean };
      w.__stop = true;
      return { tops: w.__tops, wheel: w.__wheel };
    });
    const end = await scroll();
    app.agent.open("glide");
    await idle();
    expect(wheel).toBeGreaterThan(0);
    // After the first wheel tick, the thread only goes up: the glide no longer pulls it down.
    const later = tops.filter(([t]) => t > wheel + 1).map(([, top]) => top);
    const downs = later.slice(1).filter((top, i) => top > later[i]! + 1);
    // Before the fix, the thread shook: 5 reversals of 45 to 120 px, and it ended 120 px from its bottom.
    expect(downs).toEqual([]);
    expect(end.gap).toBeGreaterThan(300);
  });

  it("glides to an ask from a preset and to a refine from the composer", async () => {
    // A preset in the menu, sent while the reader is at the top.
    await route(page, "POST", "preset", { name: "Tighter", message: "Tighten the spacing" });
    await scrollTo(0);
    await sleep(200);
    app.script({ steps: [{ text: "Preset run. " }, { gate: "preset" }] });
    await o("[data-panel] [data-menu-button]").click();
    await o("[data-menu] [data-mkey='item:presets']").click();
    const key = await page.evaluate(
      (h) =>
        [...document.querySelector(h)!.shadowRoot!.querySelectorAll("[data-menu] [data-mkey^='preset:']")]
          .map((e) => e.getAttribute("data-mkey") ?? "")
          .find((k) => k !== "preset:new"),
      HOST,
    );
    expect(key).toBeTruthy();
    await o(`[data-menu] [data-mkey='${key}']`).click();
    await gate("preset");
    await sleep(600);
    // Before the fix, the preset's ask stayed far below the body (y 2357).
    expect(await askInView()).toBe(true);
    expect((await scroll()).gap).toBeLessThanOrEqual(1);
    app.agent.open("preset");
    await idle();

    // A take with a note: its message shows in the chat.
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: {
            path: FILE,
            old: "<h1>New customer</h1>",
            new: '<h1 style={{ fontSize: "28px" /* onsite:size */ }}>Add a customer</h1>',
          },
        },
        {
          tool: "take_note",
          input: {
            title: "A louder heading",
            why: "A bigger heading, so people know at once what this page is for.",
            points: ["**Bigger** heading", "A size to try"],
            options: [{ id: "size", label: "Size", kind: "range", min: 20, max: 48, step: 2, unit: "px", default: 28 }],
          },
        },
      ],
      reply: `Made the heading louder. ${"It reads first on the page now. ".repeat(12)}`,
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await send("A louder heading");
    await idle();
    await o("[data-take-msg].on").waitFor();
    await expect.poll(() => o("[data-refine-chip]").count()).toBe(1);
    await scrollTo(0);
    await sleep(200);
    app.script({ steps: [{ text: "Refining. " }, { gate: "card" }] });
    await send("Make it bolder");
    await gate("card");
    await sleep(600);
    // Before the fix, the refine's ask stayed below the body.
    expect(await askInView()).toBe(true);
    expect((await scroll()).gap).toBeLessThanOrEqual(1);
    app.agent.open("card");
    await idle();
  });

  it("closes the panel on Escape and puts the focus on the dock, so Enter opens it again", async () => {
    await o("[data-panel] textarea").focus();
    await page.keyboard.press("Escape");
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
    // Before the fix, the focus fell to the page, and Enter did nothing.
    const dock = await page.evaluate(
      (h) => (document.querySelector(h)!.shadowRoot!.activeElement as HTMLElement | null)?.hasAttribute("data-dock"),
      HOST,
    );
    expect(dock).toBe(true);
    await page.keyboard.press("Enter");
    await o("[data-panel]").waitFor();
  });

  it("leaves the composer room in Export in a short window", async () => {
    await page.setViewportSize({ width: 1280, height: 340 });
    await sleep(500);
    await o("[data-panel] [data-menu-button]").click();
    await o("[data-menu]")
      .getByRole("menuitem", { name: /Export/ })
      .click();
    await o(".panel .vhead").waitFor();
    await sleep(400);
    const panel = await box(".panel");
    const composer = await box(".panel .composer");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 860 });
    // Before the fix, the composer's bottom 13 px were cut off.
    expect(composer.y + composer.height).toBeLessThanOrEqual(panel.y + panel.height);
    expect(errors).toEqual([]);
  });
});
