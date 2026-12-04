// The logo while a run works, in a real Chrome. A sampler in the
// page reads the dock logo's four brackets on every animation frame, as
// Chrome computes their dash offsets. While a run works, the brackets move
// round the square by the chosen rule, and the logo stays the same element
// through the run's renders. When the run ends, the brackets rest on the
// corners, and the overlay schedules no frame while idle. With Motion at
// Reduced, the dot pulses and the brackets stay; Full moves them even when
// the system asks for less motion. The fake agent runs the ask and waits
// at a gate; nothing leaves this machine.

import type { ThreadState } from "@onsite/core";
import type { Browser, CDPSession, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, context, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

/** One animation frame, as the sampler reads it. */
interface Sample {
  t: number;
  /** A number per logo element, so a new element shows. */
  logo: number;
  /** How far each bracket is round the square from the path's start, 0 to 96. */
  at: number[];
  /** The name of the dot pulse's animation, or "" with no pulse. */
  pulse: string;
}

/** The corner a bracket sits on, 0 to 3 clockwise from the top left, or null between two corners. */
const corner = (at: number) => {
  const n = at / 24;
  return Math.abs(n - Math.round(n)) < 0.02 ? Math.round(n) % 4 : null;
};
/** The brackets off their corners in a sample. */
const off = (s: Sample) => s.at.filter((a) => corner(a) === null).length;
/** The four brackets on the four corners: the logo as it is at rest. */
const formed = (s: Sample) => {
  const c = s.at.map(corner);
  return c.every((x) => x !== null) && new Set(c).size === 4;
};

describe.skipIf(!chrome)("the logo while a run works (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  let cdp: CDPSession;
  const errors: string[] = [];

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const gate = async (name: string) => {
    for (let i = 0; i < 300 && !app.agent.waitsAt(name); i++) await sleep(50);
    expect(app.agent.waitsAt(name)).toBe(true);
  };
  const idle = () =>
    expect
      .poll(async () => (await route<ThreadState>(page, "GET", "state")).running.length, { timeout: 10_000 })
      .toBe(0);

  /** Starts a run that reads a file a few times, so state events render the dock, and then waits at a gate. */
  const startRun = async (name: string) => {
    app.script({
      steps: [
        { text: "I read the form first. " },
        { tool: "src_read", input: { path: FILE } },
        { wait: 150 },
        { tool: "src_read", input: { path: FILE } },
        { wait: 150 },
        { gate: name },
      ],
    });
    await route(page, "POST", "ask", { message: "Make the heading clearer", context });
  };

  /** Starts a sampler in the page. It runs on the page's own requestAnimationFrame, which the counter does not see. */
  const startSampling = () =>
    page.evaluate((h) => {
      const w = window as unknown as {
        __samples: Sample[];
        __stop: boolean;
        __raf0: (cb: FrameRequestCallback) => number;
      };
      const ids = new WeakMap<Element, number>();
      let next = 1;
      const id = (el: Element | null) => {
        if (!el) return 0;
        if (!ids.has(el)) ids.set(el, next++);
        return ids.get(el)!;
      };
      w.__samples = [];
      w.__stop = false;
      const tick = () => {
        if (w.__stop) return;
        const svg = document.querySelector(h)!.shadowRoot!.querySelector(".dock svg[data-logo]");
        const pulse = svg?.querySelector(".dotpulse");
        w.__samples.push({
          t: performance.now(),
          logo: id(svg ?? null),
          at: [...(svg?.querySelectorAll("path") ?? [])].map((p) => {
            const d = -Number.parseFloat(getComputedStyle(p).strokeDashoffset);
            return ((d % 96) + 96) % 96;
          }),
          pulse: pulse ? getComputedStyle(pulse).animationName : "",
        });
        w.__raf0(tick);
      };
      w.__raf0(tick);
    }, HOST);
  const stopSampling = () =>
    page.evaluate(() => {
      const w = window as unknown as { __samples: Sample[]; __stop: boolean };
      w.__stop = true;
      return w.__samples;
    });
  /** The overlay's calls of requestAnimationFrame since the last reset. */
  const rafs = (reset = false) =>
    page.evaluate((r) => {
      const w = window as unknown as { __rafs: number };
      const n = w.__rafs;
      if (r) w.__rafs = 0;
      return n;
    }, reset);
  /** The main thread's script and task time, in milliseconds, from Chrome's metrics. */
  const cpu = async () => {
    const { metrics } = (await cdp.send("Performance.getMetrics")) as {
      metrics: Array<{ name: string; value: number }>;
    };
    const get = (n: string) => (metrics.find((m) => m.name === n)?.value ?? 0) * 1000;
    return { script: get("ScriptDuration"), task: get("TaskDuration") };
  };
  /** The CPU time the page took over ms milliseconds. */
  const cpuOver = async (ms: number) => {
    const a = await cpu();
    await sleep(ms);
    const b = await cpu();
    return { script: Math.round(b.script - a.script), task: Math.round(b.task - a.task) };
  };

  /** Ends the run at its gate, and waits until the logo rests: no frame is scheduled and no dash is set. */
  const endRun = async (name: string) => {
    app.agent.open(name);
    await idle();
    await expect
      .poll(() =>
        page.evaluate(
          (h) =>
            [...document.querySelector(h)!.shadowRoot!.querySelectorAll(".dock svg[data-logo] path")].every(
              (p) => (p as SVGElement).style.getPropertyValue("stroke-dashoffset") === "",
            ),
          HOST,
        ),
      )
      .toBe(true);
  };

  const setting = async (mkey: string) => {
    await o("[data-dock]").click({ button: "right" });
    await o("[data-menu] [data-mkey='item:settings']").click();
    await o(`[data-menu] [data-mkey='${mkey}']`).click();
    await expect.poll(() => o(`[data-menu] [data-mkey='${mkey}']`).getAttribute("aria-pressed")).toBe("true");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect.poll(() => o("[data-menu]").isHidden()).toBe(true);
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
    // Counts the page's calls of requestAnimationFrame. The sampler keeps the browser's own.
    await page.addInitScript(() => {
      const w = window as unknown as { __rafs: number; __raf0: (cb: FrameRequestCallback) => number };
      const raf = window.requestAnimationFrame.bind(window);
      w.__rafs = 0;
      w.__raf0 = raf;
      window.requestAnimationFrame = (cb) => {
        w.__rafs++;
        return raf(cb);
      };
    });
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
    cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("hops the brackets round the square while a run works, and rests them on the corners after it", async () => {
    // Idle: the logo rests, and the overlay schedules no frame.
    await sleep(500);
    await rafs(true);
    const idleCpu = await cpuOver(1000);
    expect(await rafs()).toBe(0);

    await startSampling();
    await startRun("hops");
    await gate("hops");
    await sleep(1200);
    const during = await stopSampling();
    // Without the sampler, which reads styles on each frame: the numbers for the ticket's notes, per second.
    const runCpu = await cpuOver(1000);
    console.info(`working logo CPU: idle ${JSON.stringify(idleCpu)} ms/s, during a run ${JSON.stringify(runCpu)} ms/s`);

    const moving = during.filter((s) => s.at.length === 4);
    expect(moving.length).toBeGreaterThan(40);
    // One logo element through the run's renders: a render never builds it again.
    expect(new Set(moving.map((s) => s.logo)).size).toBe(1);
    // Corner hops: all four leave their corners together, and the logo forms again one corner on.
    expect(moving.some((s) => off(s) === 4)).toBe(true);
    expect(moving.some((s) => off(s) === 1 || off(s) === 2 || off(s) === 3)).toBe(false);
    expect(moving.some((s) => formed(s) && corner(s.at[0]!) !== 0)).toBe(true);
    // Clockwise and smooth: no bracket jumps back or far between two frames.
    for (let k = 1; k < moving.length; k++) {
      for (let i = 0; i < 4; i++) {
        const step = (moving[k]!.at[i]! - moving[k - 1]!.at[i]! + 96) % 96;
        expect(step, `bracket ${i} at frame ${k}`).toBeLessThan(10);
      }
    }
    // The dot stays still: no pulse.
    expect(moving.every((s) => s.pulse === "")).toBe(true);

    await endRun("hops");
    await startSampling();
    await sleep(300);
    const after = await stopSampling();
    expect(after.length).toBeGreaterThan(5);
    expect(after.every(formed)).toBe(true);
    // Idle again: no frame scheduled.
    await sleep(300);
    await rafs(true);
    await sleep(1000);
    expect(await rafs()).toBe(0);
    expect(errors).toEqual([]);
  });

  it("runs one bracket at a time with Relay, and rests on the corners after the run", async () => {
    await setting("set:Working animation:relay");
    await startSampling();
    await startRun("relay");
    await gate("relay");
    await sleep(1200);
    const during = (await stopSampling()).filter((s) => s.at.length === 4);
    // One bracket runs while the others wait, and the runs go round: each bracket ran.
    expect(during.some((s) => off(s) === 1)).toBe(true);
    expect(during.every((s) => off(s) <= 1)).toBe(true);
    const ran = new Set(during.flatMap((s) => s.at.map((a, i) => (corner(a) === null ? i : -1)).filter((i) => i >= 0)));
    expect([...ran].sort()).toEqual([0, 1, 2, 3]);
    await endRun("relay");
    await startSampling();
    await sleep(200);
    expect((await stopSampling()).every(formed)).toBe(true);
    await setting("set:Working animation:hops");
    expect(errors).toEqual([]);
  });

  it("shows the pulse after a switch to Pulse during a run only once the brackets sit on their corners", async () => {
    // Relay keeps a bracket moving most of the time, so the switch comes while one runs.
    await setting("set:Working animation:relay");
    await startSampling();
    await startRun("switch");
    await gate("switch");
    await sleep(600);
    await o("[data-dock]").click({ button: "right" });
    await o("[data-menu] [data-mkey='item:settings']").click();
    // Pulse, picked in the frame where a bracket has just left its corner.
    await page.evaluate(
      (h) =>
        new Promise<void>((ok) => {
          const root = document.querySelector(h)!.shadowRoot!;
          const raf = (window as unknown as { __raf0: (cb: FrameRequestCallback) => number }).__raf0;
          const tick = () => {
            const moving = [...root.querySelectorAll(".dock svg[data-logo] path")].some((p) => {
              const at = (((-Number.parseFloat(getComputedStyle(p).strokeDashoffset) % 96) + 96) % 96) / 24;
              return Math.abs(at - Math.round(at)) > 0.01;
            });
            if (!moving) return raf(tick);
            root.querySelector<HTMLElement>("[data-menu] [data-mkey='set:Working animation:pulse']")!.click();
            ok();
          };
          raf(tick);
        }),
      HOST,
    );
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await sleep(900);
    const all = (await stopSampling()).filter((s) => s.at.length === 4);
    await endRun("switch");
    await setting("set:Working animation:hops");
    const pulsing = all.filter((s) => s.pulse !== "");
    expect(pulsing.length).toBeGreaterThan(10);
    // Before the fix, the dot pulsed for about 18 frames while the brackets still ran to their corners.
    expect(pulsing.filter((s) => !formed(s))).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("pulses the dot and keeps the brackets still with Motion at Reduced, and Full moves them on a reduced system", async () => {
    await setting("set:Motion:reduce");
    expect(await page.evaluate((h) => document.querySelector(h)!.getAttribute("data-motion"), HOST)).toBe("reduce");
    await startSampling();
    await startRun("reduced");
    await gate("reduced");
    await rafs(true);
    await sleep(800);
    const reduced = (await stopSampling()).filter((s) => s.at.length === 4);
    // For the notes: the same run with the dot pulse, which is CSS only.
    console.info(`working logo CPU: during a run with the pulse ${JSON.stringify(await cpuOver(1000))} ms/s`);
    expect(reduced.length).toBeGreaterThan(10);
    // The dot pulses with the soft ring of reduced motion, and the brackets stay on their own corners.
    const running = reduced.filter((s) => s.pulse !== "");
    expect(running.length).toBeGreaterThan(10);
    expect(running.every((s) => s.pulse === "os-dotfade")).toBe(true);
    expect(reduced.every((s) => s.at.every((a, i) => corner(a) === i))).toBe(true);
    await endRun("reduced");

    // The system asks for less motion, and Full wins: the brackets move.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setting("set:Motion:full");
    expect(await page.evaluate((h) => document.querySelector(h)!.getAttribute("data-motion"), HOST)).toBe("full");
    await startSampling();
    await startRun("full");
    await gate("full");
    await sleep(1200);
    const full = (await stopSampling()).filter((s) => s.at.length === 4);
    expect(full.some((s) => off(s) === 4)).toBe(true);
    expect(full.every((s) => s.pulse === "")).toBe(true);
    await endRun("full");

    // System follows the system again: the pulse of reduced motion.
    await setting("set:Motion:system");
    expect(await page.evaluate((h) => document.querySelector(h)!.getAttribute("data-motion"), HOST)).toBe("reduce");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect
      .poll(() => page.evaluate((h) => document.querySelector(h)!.getAttribute("data-motion"), HOST))
      .toBe("full");
    expect(errors).toEqual([]);
  });
});
