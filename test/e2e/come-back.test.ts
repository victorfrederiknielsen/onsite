// Frames, labels and the selection come back when their element does, and
// follow every layout change, in a real Chrome with the fake agent.

import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, context, HOST, launch, route, settled, startApp } from "./harness.ts";

const DASHBOARD = "src/pages/Dashboard.tsx";
const KPI = "src/components/dashboard/KpiCard.tsx";
// The card's opening tag in its source, and a div in its place.
// biome-ignore lint/suspicious/noTemplateCurlyInString: JSX source in the card's file, not a template.
const KPI_A = "<a className={`kpi kpi-${tone}`} href={href}>";
// biome-ignore lint/suspicious/noTemplateCurlyInString: JSX source in the card's file, not a template.
const KPI_DIV = "<div className={`kpi kpi-${tone}`}>";
const INVOICES = "src/pages/Invoices.tsx";
/** The second stat on the invoice list: "Overdue". */
const STAT = "section.stats > .stat:nth-child(2)";

describe.skipIf(!chrome)("frames and the selection come back (real Chrome)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  /** Types in the quick chat once its entrance has played: Playwright would scroll a moving part into view. */
  const typeQuick = async (text: string) => {
    await o("[data-quick]").waitFor();
    await settled(o("[data-quick]"));
    await o("[data-quick] textarea").fill(text);
  };
  const state = () => route<ThreadState>(page, "GET", "state");
  const idle = () => expect.poll(async () => (await state()).running.length, { timeout: 15_000 }).toBe(0);
  /** The frames and labels that show now: a drawing of the page layer that hides has `hidden`. */
  const shown = () =>
    page.evaluate((h) => {
      const root = document.querySelector(h)!.shadowRoot!;
      const count = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)].filter((e) => !e.hidden).length;
      return { frames: count(".box.frame"), labels: count(".flabel") };
    }, HOST);
  /** Skips every open take, so the next test starts with no frame. */
  const skipAll = async () => {
    for (const t of (await state()).takes.filter((x) => x.state === "open"))
      await route(page, "POST", "skip", { take: t.id });
    await expect.poll(() => o(".flabel").count()).toBe(0);
  };
  const go = async (hash: string, ready: string) => {
    await page.evaluate((x) => {
      location.hash = x;
    }, hash);
    await page.waitForSelector(ready);
  };
  /** Starts a test on a page with no run, no open take and no quick chat, whatever the test before left. */
  const start = async (hash: string, ready: string) => {
    await idle();
    await skipAll();
    if (await o("[data-quick]").count()) await page.keyboard.press("Escape");
    await expect.poll(() => o("[data-quick]").count()).toBe(0);
    await go(hash, ready);
    await page.evaluate(() => scrollTo(0, 0));
  };

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    // Counts the page's WebSockets, for the check of Vite's client (D9).
    await page.addInitScript(() => {
      const w = window as unknown as { __sockets: string[]; WebSocket: typeof WebSocket };
      w.__sockets = [];
      const Real = w.WebSocket;
      w.WebSocket = class extends Real {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          w.__sockets.push(String(url));
        }
      };
    });
    await page.goto(`${app.url}/#/dashboard`);
    await page.waitForSelector("h1");
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("uses the page's own Vite client in source mode: one client, one WebSocket (D9)", async () => {
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => ({
      sockets: (window as unknown as { __sockets: string[] }).__sockets.length,
      clients: performance
        .getEntriesByType("resource")
        .map((e) => new URL(e.name).pathname + new URL(e.name).search)
        .filter((p) => p.startsWith("/@vite/client")),
    }));
    expect(got).toEqual({ sockets: 1, clients: ["/@vite/client"] });
  });

  it("draws a frame and its label again in the frame that their element comes back, after Back (D1)", async () => {
    await start("/dashboard", ".kpi");
    app.script({
      steps: [{ tool: "src_edit", input: { path: DASHBOARD, old: "<h1>Good afternoon,", new: "<h1>Hi there," } }],
      reply: "Done.",
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await typeQuick("Shorter");
    await o("[data-quick] [data-send]").click();
    await page.waitForFunction(() => document.querySelector("h1")?.textContent?.startsWith("Hi there"));
    await idle();
    await expect.poll(shown).toEqual({ frames: 1, labels: 1 });

    // On another page the heading is gone, and so are its frame and label.
    await go("/reports", "h1");
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Reports");
    await expect.poll(shown).toEqual({ frames: 0, labels: 0 });

    // Back: count the animation frames from the heading's return to its frame's. The count is read at the
    // start of each frame, before the layer places; 1 means the frame was drawn before the heading's first paint.
    const frames = await page.evaluate(
      (h) =>
        new Promise<number>((ok) => {
          const root = document.querySelector(h)!.shadowRoot!;
          let back = -1;
          let n = 0;
          const tick = () => {
            if (back < 0 && document.querySelector("h1")?.textContent?.startsWith("Hi there")) back = n;
            const framed = [...root.querySelectorAll<HTMLElement>(".box.frame")].some((b) => !b.hidden);
            if (back >= 0 && framed) return ok(n - back);
            if (n++ > 600) return ok(-1);
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
          history.back();
        }),
      HOST,
    );
    expect(frames).toBeGreaterThanOrEqual(0);
    expect(frames).toBeLessThanOrEqual(1);
    await expect.poll(shown).toEqual({ frames: 1, labels: 1 });
    await skipAll();
  });

  it("finds the selection again after a write replaces it; the quick chat stays with its text (D2)", async () => {
    await start("/dashboard", ".kpi");
    app.script({
      steps: [
        { text: "Working." },
        { gate: "d2" },
        { tool: "src_edit", input: { path: KPI, old: KPI_A, new: KPI_DIV } },
        { tool: "src_edit", input: { path: KPI, old: "    </a>", new: "    </div>" } },
      ],
      reply: "Done.",
    });
    // An ask with no selection, which will put a div in place of each card.
    await route(page, "POST", "ask", { message: "Cards as divs", context });
    await expect.poll(async () => (await state()).running.length).not.toBe(0);
    // The person selects the second card and types while the run works.
    const k = (await page.locator(".kpi").nth(1).boundingBox())!;
    await page.keyboard.down("Alt");
    await page.mouse.click(k.x + 6, k.y + 6);
    await page.keyboard.up("Alt");
    await typeQuick("About this card");
    app.agent.open("d2");
    await page.waitForFunction(() => document.querySelector(".kpi")?.tagName === "DIV");
    // The selection's outline and the quick chat sit on the new card.
    await expect
      .poll(() =>
        page.evaluate((h) => {
          const root = document.querySelector(h)!.shadowRoot!;
          const box = root.querySelector<HTMLElement>(".box.pinned");
          const card = root.querySelector<HTMLElement>("[data-quick]");
          const r = document.querySelectorAll(".kpi")[1]!.getBoundingClientRect();
          const b = box?.getBoundingClientRect();
          return {
            outline: !!b && !box!.hidden && Math.abs(b.left - (r.left - 4)) < 1 && Math.abs(b.top - (r.top - 4)) < 1,
            quick: card ? getComputedStyle(card).visibility : "none",
          };
        }, HOST),
      )
      .toEqual({ outline: true, quick: "visible" });
    expect(await o("[data-quick] textarea").inputValue()).toBe("About this card");
    await idle();
    await page.keyboard.press("Escape");
    await expect.poll(() => o("[data-quick]").count()).toBe(0);
    await skipAll();
  });

  it("moves a selection outline with a CSS transition of its element, frame by frame (D8)", async () => {
    await start("/dashboard", ".kpi");
    await page.mouse.move(5, 300);
    await page.waitForTimeout(300);
    const k = (await page.locator(".kpi").first().boundingBox())!;
    await page.keyboard.down("Alt");
    await page.mouse.click(k.x + 6, k.y + 6);
    await page.keyboard.up("Alt");
    await o(".box.pinned").waitFor();
    // Off the card: it drops back down over 0.15 s. Each frame, the outline sits on the card.
    const drift = page.evaluate(
      (h) =>
        new Promise<number>((ok) => {
          const root = document.querySelector(h)!.shadowRoot!;
          const card = document.querySelector(".kpi")!;
          let worst = 0;
          const start = performance.now();
          const tick = () => {
            const box = root.querySelector<HTMLElement>(".box.pinned")!.getBoundingClientRect();
            worst = Math.max(worst, Math.abs(box.top - (card.getBoundingClientRect().top - 4)));
            if (performance.now() - start > 400) return ok(worst);
            requestAnimationFrame(() => setTimeout(tick, 0));
          };
          requestAnimationFrame(() => setTimeout(tick, 0));
        }),
      HOST,
    );
    await page.mouse.move(5, 300);
    // Before the fix, the outline stayed at the lifted place, 2 px off, until the transition ended.
    expect(await drift).toBeLessThan(1);
    await page.keyboard.press("Escape");
    await expect.poll(() => o("[data-quick]").count()).toBe(0);
  });

  it("shows the hover box at once when Alt goes down, with no move of the pointer (D11)", async () => {
    await start("/dashboard", ".kpi");
    const h = (await page.locator("h1").boundingBox())!;
    await page.mouse.move(h.x + 5, h.y + 5);
    await page.waitForTimeout(100);
    expect(await o(".box.hover").count()).toBe(0);
    await page.keyboard.down("Alt");
    await expect.poll(() => o(".box.hover").count(), { timeout: 1000 }).toBe(1);
    await page.keyboard.up("Alt");
    await expect.poll(() => o(".box.hover").count()).toBe(0);
  });

  it("hides the quick chat while its element is off screen; it comes back with its text and focus (B13)", async () => {
    await start("/invoices", STAT);
    await page.click(STAT, { modifiers: ["Alt"] });
    await typeQuick("Rename overdue");
    const look = () =>
      page.evaluate((h) => {
        const root = document.querySelector(h)!.shadowRoot!;
        const card = root.querySelector<HTMLElement>("[data-quick]")!;
        return { visibility: getComputedStyle(card).visibility, focus: root.activeElement?.tagName ?? "" };
      }, HOST);
    await expect.poll(look).toEqual({ visibility: "visible", focus: "TEXTAREA" });
    await page.evaluate(() => scrollTo(0, 600));
    await expect.poll(look).toEqual({ visibility: "hidden", focus: "" });
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(look).toEqual({ visibility: "visible", focus: "TEXTAREA" });
    expect(await o("[data-quick] textarea").inputValue()).toBe("Rename overdue");
    await page.keyboard.press("Escape");
    await expect.poll(() => o("[data-quick]").count()).toBe(0);
  });

  it("keeps the card and the label while most of the card is on screen, after the element left it (B3)", async () => {
    await start("/invoices", STAT);
    app.script({
      steps: [
        {
          tool: "src_edit",
          input: {
            path: INVOICES,
            old: '<span className="muted">Overdue</span>',
            new: '<span className="muted">Past due</span>',
          },
        },
        {
          tool: "take_note",
          input: {
            title: "Plain label",
            why: "Past due is plainer than overdue.",
            points: ["**Past due** label", "Same number", "Same colour"],
          },
        },
      ],
      reply: "Done.",
    });
    // The stat's number: a short element beside a tall card.
    const number = `${STAT} strong`;
    await page.click(number, { modifiers: ["Alt"] });
    await typeQuick("Plainer label");
    await o("[data-quick] [data-send]").click();
    await idle();
    await o(".tcard").waitFor();
    await page.mouse.move(5, 845);
    /** What shows after a scroll to `y`, and how much of the card is inside the viewport. */
    const at = (y: number) =>
      page.evaluate(
        ([h, sel, top]) =>
          new Promise<{ el: number; seen: number; card: boolean; label: boolean }>((ok) => {
            scrollTo(0, top as number);
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                const root = document.querySelector(h as string)!.shadowRoot!;
                const card = root.querySelector<HTMLElement>(".tcard")!;
                const label = root.querySelector<HTMLElement>(".flabel")!;
                const c = card.getBoundingClientRect();
                const seen = (Math.min(c.bottom, innerHeight) - Math.max(c.top, 0)) / c.height;
                const el = document.querySelector(sel as string)!.getBoundingClientRect().bottom;
                ok({ el, seen, card: !card.hidden, label: !label.hidden });
              }),
            );
          }),
        [HOST, number, y] as const,
      );
    const top0 = await at(0);
    expect(top0.card && top0.label).toBe(true);
    // Just past the point where the element left the screen: the card is mostly on screen, so it stays.
    const off = await at(top0.el + 5);
    expect(off.el).toBeLessThan(0);
    expect(off.seen).toBeGreaterThan(0.5);
    expect(off).toMatchObject({ card: true, label: true });
    // Further: most of the card is off screen, so the card and the label hide.
    const gone = await at(top0.el + 400);
    expect(gone.seen).toBeLessThan(0.5);
    expect(gone).toMatchObject({ card: false, label: false });
    await page.evaluate(() => scrollTo(0, 0));
    await skipAll();
  });
});
