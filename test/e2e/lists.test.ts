// Selections and frames on lists, where many elements share one stamp, the
// gone bar and the motion the layer follows (T-041, ADR 0015), in a real
// Chrome with the fake agent. Each test starts on its own page with no
// open take and no quick chat.

import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, settled, startApp } from "./harness.ts";

const BADGE = "src/components/StatusBadge.tsx";
const MODAL = "src/components/ui/Modal.tsx";
const ROWS = "table.breakdown tbody tr";
/** The customer link in each row of the report's breakdown: one stamp for every row. */
const LINKS = `${ROWS} a`;
/** The customer's name in each row of the customer list: one stamp for every row. */
const NAMES = ".customer-cell strong";

describe.skipIf(!chrome)("selections and frames on lists (T-041, real Chrome)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  const idle = () => expect.poll(async () => (await state()).running, { timeout: 15_000 }).toBe("");
  /** Skips every open take, so the next test starts with no frame. */
  const skipAll = async () => {
    for (const t of (await state()).takes.filter((x) => x.state === "open"))
      await route(page, "POST", "skip", { take: t.id });
    await expect.poll(() => o(".framebar").count()).toBe(0);
  };
  /** Starts a test on a page with no run, no open take, no selection, no quick chat and the panel closed. */
  const start = async (hash: string, ready: string) => {
    await page.keyboard.up("Alt");
    await idle();
    await skipAll();
    // A selection that a failed test left: a reload clears it.
    if (await o(".box.pinned").count()) {
      await page.reload();
      await o("[data-dock]").waitFor();
    }
    if (await o("[data-quick]").count()) await page.keyboard.press("Escape");
    await expect.poll(() => o("[data-quick]").count()).toBe(0);
    if (await o("[data-panel]").count()) await o("[data-dock]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
    await page.evaluate((x) => {
      location.hash = x;
    }, hash);
    await page.waitForSelector(ready);
    await page.evaluate(() => scrollTo(0, 0));
    await page.mouse.move(5, 845);
  };
  /** Alt-clicks an app element with the mouse, as a person does. */
  const altClick = async (sel: string, nth = 0) => {
    const b = (await page.locator(sel).nth(nth).boundingBox())!;
    await page.mouse.move(b.x + 6, b.y + 6);
    await page.keyboard.down("Alt");
    await page.mouse.click(b.x + 6, b.y + 6);
    await page.keyboard.up("Alt");
  };
  /** Types in the quick chat once its entrance has played: Playwright would scroll a moving part into view. */
  const typeQuick = async (text: string) => {
    await o("[data-quick]").waitFor();
    await settled(o("[data-quick]"));
    await o("[data-quick] textarea").fill(text);
  };
  /**
   * Each selection's outline in the layer, as the words of the element
   * under it (the first cell of a row), or "hidden". The element under it
   * is the one that shares the most area with it: a scroll area may cut
   * the outline. Every outline in the DOM counts, so one left behind shows.
   */
  const outlines = (sel: string) =>
    page.evaluate(
      ([h, s]) => {
        const root = document.querySelector(h!)!.shadowRoot!;
        const els = [...document.querySelectorAll(s!)];
        const shared = (a: DOMRect, b: DOMRect) =>
          Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
          Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        return [...root.querySelectorAll<HTMLElement>(".box.pinned")].map((b) => {
          if (b.hidden) return "hidden";
          const r = b.getBoundingClientRect();
          let on: Element | undefined;
          let most = 0;
          for (const e of els) {
            const q = e.getBoundingClientRect();
            const area = shared(r, q) / Math.max(1, q.width * q.height);
            if (area > most) {
              most = area;
              on = e;
            }
          }
          return on && most > 0.5 ? ((on.querySelector("td") ?? on).textContent ?? "") : "?";
        });
      },
      [HOST, sel],
    );
  const quick = () =>
    page.evaluate((h) => {
      const root = document.querySelector(h)!.shadowRoot!;
      const card = root.querySelector<HTMLElement>("[data-quick]");
      return { shows: card ? getComputedStyle(card).visibility : "none", focus: root.activeElement?.tagName ?? "" };
    }, HOST);
  /** Sets the customer list's search, as typing does. */
  const search = (text: string) =>
    page.evaluate((t) => {
      const input = document.querySelector<HTMLInputElement>('input[type="search"].input')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, t);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, text);
  /**
   * The largest gap, in px, between a pinned outline and the element under
   * it, in each frame that the page paints for `ms` while `act` runs.
   */
  const driftWhile = async (sel: string, ms: number, act: () => Promise<unknown>) => {
    const done = page.evaluate(
      ([h, s, t]) =>
        new Promise<number>((ok) => {
          const root = document.querySelector(h as string)!.shadowRoot!;
          let worst = 0;
          const begin = performance.now();
          const tick = () => {
            const el = document.querySelector(s as string);
            const box = root.querySelector<HTMLElement>(".box.pinned");
            if (el && box && !box.hidden) {
              const a = box.getBoundingClientRect();
              const b = el.getBoundingClientRect();
              worst = Math.max(worst, Math.abs(a.left - (b.left - 4)), Math.abs(a.top - (b.top - 4)));
            }
            if (performance.now() - begin > (t as number)) return ok(worst);
            requestAnimationFrame(() => setTimeout(tick, 0));
          };
          requestAnimationFrame(() => setTimeout(tick, 0));
        }),
      [HOST, sel, ms] as const,
    );
    await act();
    return done;
  };

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await page.goto(`${app.url}/#/dashboard`);
    await page.waitForSelector("h1");
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("keeps one outline per selection on a list and leaves none behind, after each step (D2-1)", async () => {
    await start("/reports", ROWS);
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await page.locator("table.breakdown").scrollIntoViewIfNeeded();
    const n = await page.locator(ROWS).count();
    const names = await page.locator(LINKS).allTextContents();
    await altClick(LINKS, n - 2);
    await altClick(LINKS, n - 1);
    await expect.poll(() => outlines(LINKS)).toEqual([names[n - 2], names[n - 1]]);
    // One customer: the report's loading state takes every row away, then one row comes back.
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator(".report-filters select").nth(1).selectOption({ index: 1 });
    await expect.poll(() => page.locator(ROWS).count()).toBe(1);
    await page.waitForTimeout(300);
    // Both selections are gone, and neither took the one row.
    expect(await outlines(LINKS)).toEqual(["hidden", "hidden"]);
    // Hovers with Alt held draw the layer again: still one outline per selection.
    // Alt is held longer than a tap: two taps would close the panel.
    for (const [i, sel] of ["h1", ".report-filters", "h1"].entries()) {
      const r = (await page.locator(sel).first().boundingBox())!;
      await page.keyboard.down("Alt");
      await page.waitForTimeout(300);
      await page.mouse.move(r.x + 5 + i, r.y + 5);
      await page.waitForTimeout(100);
      await page.keyboard.up("Alt");
    }
    expect(await outlines(LINKS)).toEqual(["hidden", "hidden"]);
    // Every customer again: each selection is back on its own row.
    await page.locator(".report-filters select").nth(1).selectOption({ index: 0 });
    await expect.poll(() => page.locator(ROWS).count()).toBe(n);
    await page.locator("table.breakdown").scrollIntoViewIfNeeded();
    await expect.poll(() => outlines(LINKS)).toEqual([names[n - 2], names[n - 1]]);
    // Left out, they leave nothing behind, here and on the next page.
    await o('[aria-label="Leave out element 2"]').click();
    await o('[aria-label="Leave out element 1"]').click();
    expect(await outlines(LINKS)).toEqual([]);
    await page.evaluate(() => {
      location.hash = "/dashboard";
    });
    await page.waitForSelector(".kpi");
    expect(await o(".box.pinned").count()).toBe(0);
    await o("[data-dock]").click();
  });

  it("keeps a selection gone while a filter hides its row, and finds it on its own row after (D2-2)", async () => {
    await start("/customers", NAMES);
    const names = await page.locator(NAMES).allTextContents();
    await altClick(NAMES, 3);
    await typeQuick("Make this bold");
    expect(await outlines(NAMES)).toEqual([names[3]]);
    // A filter that keeps the first row but not the selected one.
    const city = (await page.locator("table tbody tr").first().locator("td").nth(1).textContent())!;
    await search(city.split(",")[0]!);
    await expect.poll(() => page.locator(NAMES).count()).toBeLessThan(names.length);
    // It stays gone: no outline on another row, and the quick chat hides with its text.
    await expect.poll(() => outlines(NAMES)).toEqual(["hidden"]);
    expect((await quick()).shows).toBe("hidden");
    await search("");
    await expect.poll(() => outlines(NAMES)).toEqual([names[3]]);
    await expect.poll(quick).toEqual({ shows: "visible", focus: "TEXTAREA" });
    expect(await o("[data-quick] textarea").inputValue()).toBe("Make this bold");
    await page.keyboard.press("Escape");
  });

  it("shows the quick chat with the focus beside a new selection while the first one is gone (D2-5)", async () => {
    await start("/customers", NAMES);
    await altClick(NAMES, 2);
    await typeQuick("Make this bold");
    await search("zzzz");
    await expect.poll(quick).toEqual({ shows: "hidden", focus: "" });
    await altClick("h1");
    await expect.poll(quick).toEqual({ shows: "visible", focus: "TEXTAREA" });
    await page.keyboard.type(" and big");
    expect(await o("[data-quick] textarea").inputValue()).toBe("Make this bold and big");
    await page.keyboard.press("Escape");
    await search("");
  });

  it("leaves Alt and Alt+arrows to a focused text field; over the page, Alt hovers at once (D2-4)", async () => {
    await start("/customers", NAMES);
    // The keys that reach the page, and whether something took them.
    await page.evaluate(() => {
      const w = window as unknown as { __keys: string[] };
      w.__keys = [];
      addEventListener("keydown", (e) => w.__keys.push(`${e.key}${e.defaultPrevented ? ":taken" : ""}`));
    });
    const keys = () => page.evaluate(() => (window as unknown as { __keys: string[] }).__keys.splice(0));
    const hover = () => o(".box.hover").count();
    // The app's search field has the focus; the pointer rests on a row.
    await page.locator('input[type="search"].input').click();
    await page.keyboard.type("o");
    const cell = (await page.locator(NAMES).nth(1).boundingBox())!;
    await page.mouse.move(cell.x + 5, cell.y + 5);
    await keys();
    await page.keyboard.down("Alt");
    await page.waitForTimeout(80);
    expect(await hover()).toBe(0);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.up("Alt");
    expect(await keys()).toEqual(["Alt", "ArrowUp", "ArrowDown"]);
    expect(await hover()).toBe(0);
    // The quick chat's text has the focus: the same.
    await altClick(NAMES, 1);
    await typeQuick("line one\nline two");
    await o("[data-quick] textarea").evaluate((t) => {
      const w = window as unknown as { __keys: string[] };
      t.addEventListener("keydown", (e) =>
        w.__keys.push(`${(e as KeyboardEvent).key}${e.defaultPrevented ? ":taken" : ""}`),
      );
    });
    await page.mouse.move(cell.x + 5, cell.y + 60);
    await keys();
    await page.keyboard.down("Alt");
    await page.waitForTimeout(80);
    expect(await hover()).toBe(0);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.up("Alt");
    expect(await hover()).toBe(0);
    // The text field got Alt+↑ untaken, once at the field and once at the window.
    expect(await keys()).toEqual(["Alt", "Alt", "ArrowUp", "ArrowUp"]);
    await page.keyboard.press("Escape");
    await expect.poll(() => o("[data-quick]").count()).toBe(0);
    // No text field has the focus: Alt shows the hover at once, with no move of the pointer.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(cell.x + 5, cell.y + 5);
    await page.waitForTimeout(80);
    await page.keyboard.down("Alt");
    await expect.poll(hover, { timeout: 1000 }).toBe(1);
    await page.keyboard.up("Alt");
    await search("");
  });

  it("frames every badge again when a filter brings them back, in the frame they appear (D2-3)", async () => {
    await start("/invoices", ".badge");
    app.script({
      steps: [
        { tool: "src_edit", input: { path: BADGE, old: "{labels[status]}</span>", new: "{labels[status]} ·</span>" } },
      ],
      reply: "Done.",
    });
    // The app's badges only: a Playwright locator also finds the overlay's own parts in its shadow root.
    const badges = () => page.evaluate(() => document.querySelectorAll(".badge").length);
    const all = await badges();
    await altClick(".badge", 4);
    await typeQuick("Add a dot");
    await page.keyboard.press("Control+Enter");
    await idle();
    await page.mouse.move(5, 845);
    const frames = () =>
      page.evaluate(
        (h) =>
          [...document.querySelector(h)!.shadowRoot!.querySelectorAll<HTMLElement>(".box.frame")].filter(
            (b) => !b.hidden,
          ).length,
        HOST,
      );
    await expect.poll(frames).toBe(all);
    const pill = (name: RegExp) => page.locator("nav.chips a", { hasText: name }).first();
    await pill(/^Overdue/).click();
    await expect.poll(badges).toBeLessThan(all);
    await expect.poll(frames).toBe(await badges());
    // Each frame that the page paints: how many badges, and how many frames. A ResizeObserver
    // reads them after the frame's animation callbacks and its layout, just before the paint.
    // The dot that it watches sits in a shadow root of its own, so the overlay does not see it change.
    const seen = page.evaluate(
      (h) =>
        new Promise<string[]>((ok) => {
          const root = document.querySelector(h)!.shadowRoot!;
          const out: string[] = [];
          const holder = document.createElement("div");
          holder.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;";
          const dot = document.createElement("div");
          dot.style.cssText = "width:1px;height:1px;";
          holder.attachShadow({ mode: "open" }).append(dot);
          document.body.append(holder);
          const watch = new ResizeObserver(() => {
            const shown = [...root.querySelectorAll<HTMLElement>(".box.frame")].filter((b) => !b.hidden).length;
            out.push(`${document.querySelectorAll(".badge").length}/${shown}`);
          });
          watch.observe(dot);
          const begin = performance.now();
          const tick = () => {
            if (performance.now() - begin > 600) {
              watch.disconnect();
              holder.remove();
              return ok(out);
            }
            dot.style.width = dot.style.width === "1px" ? "2px" : "1px";
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
      HOST,
    );
    await pill(/^All/).click();
    const painted = await seen;
    // Before T-041 the frame stayed on the three overdue badges.
    expect(painted.at(-1)).toBe(`${all}/${all}`);
    expect(painted.filter((x) => x.startsWith(`${all}/`) && x !== `${all}/${all}`)).toEqual([]);
    await skipAll();
  });

  it("keeps the open bar when a take removes its element, and hides it when its modal closes (D2-8)", async () => {
    await start("/invoices/INV-2044", "h1");
    await page.getByRole("button", { name: "Record payment" }).click();
    await page.waitForSelector(".modal h2");
    app.script({
      steps: [{ tool: "src_edit", input: { path: MODAL, old: "<h2>{title}</h2>", new: "<h2>{title}!</h2>" } }],
      reply: "Done.",
    });
    await altClick(".modal h2");
    await typeQuick("Louder");
    await page.keyboard.press("Control+Enter");
    await page.waitForFunction(() => document.querySelector(".modal h2")?.textContent?.endsWith("!"));
    await idle();
    await page.mouse.move(5, 845);
    const bar = () =>
      page.evaluate((h) => {
        const b = document.querySelector(h)!.shadowRoot!.querySelector<HTMLElement>(".framebar");
        return b ? !b.hidden : null;
      }, HOST);
    await expect.poll(bar).toBe(true);
    // The modal closes on the same address: before T-041 the bar stayed over the page.
    await page.locator(".modal .icon-button").click();
    await expect.poll(() => page.locator(".modal").count()).toBe(0);
    await expect.poll(bar).toBe(false);
    // The modal opens again: the frame and its bar are back.
    await page.getByRole("button", { name: "Record payment" }).click();
    await page.waitForSelector(".modal h2");
    await expect.poll(bar).toBe(true);
    await page.locator(".modal .icon-button").click();
    await skipAll();
  });

  it("follows the keyframe animation of a drawer that brings a selection back (D2-9)", async () => {
    await start("/board", ".task-card");
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await page.locator(".task-card").first().click();
    await page.waitForSelector(".drawer-title");
    await page.waitForTimeout(300);
    await altClick(".drawer-title");
    await o(".box.pinned").waitFor();
    await page.locator(".drawer-close").click();
    await expect.poll(() => page.locator(".drawer").count()).toBe(0);
    // The drawer slides in over 180 ms: the outline moves with it, frame by frame.
    const worst = await driftWhile(".drawer-title", 500, () => page.locator(".task-card").first().click());
    // Before T-041 the outline sat 20 px off for 330 ms.
    expect(worst).toBeLessThan(1);
    await o('[aria-label="Leave out element 1"]').click();
    await page.locator(".drawer-close").click();
    await o("[data-dock]").click();
  });

  it("places no more than a few times a second while a transition loops elsewhere (D2-10)", async () => {
    await start("/dashboard", ".kpi");
    // With the panel open, the selection has no quick chat: each placement reads the card's box once.
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await altClick(".kpi", 3);
    await o(".box.pinned").waitFor();
    await page.mouse.move(5, 845);
    // Count the reads per second.
    const rate = (ms: number) =>
      page.evaluate(
        (t) =>
          new Promise<number>((ok) => {
            const card = document.querySelectorAll(".kpi")[3] as HTMLElement & { getBoundingClientRect: () => DOMRect };
            let n = 0;
            card.getBoundingClientRect = () => {
              n++;
              return Element.prototype.getBoundingClientRect.call(card);
            };
            setTimeout(() => {
              delete (card as Partial<typeof card>).getBoundingClientRect;
              ok((n * 1000) / t);
            }, t);
          }),
        ms,
      );
    await page.evaluate(() => {
      const d = document.createElement("div");
      d.id = "t041-loop";
      d.style.cssText = "width:20px;height:20px;transition:transform 300ms linear";
      document.querySelector("main, #root")!.append(d);
      let on = false;
      (window as unknown as { __loop: number }).__loop = window.setInterval(() => {
        on = !on;
        d.style.transform = on ? "translateX(40px)" : "none";
      }, 250);
    });
    const busy = await rate(2000);
    await page.evaluate(() => {
      clearInterval((window as unknown as { __loop: number }).__loop);
      document.getElementById("t041-loop")?.remove();
    });
    // Before T-041 the layer placed on every frame: about 60 times a second.
    expect(busy).toBeLessThan(25);
    await o('[aria-label="Leave out element 1"]').click();
    await o("[data-dock]").click();
  });

  it("follows a transition longer than 3 s to its end (D2-11)", async () => {
    await start("/dashboard", ".kpi");
    await altClick(".kpi", 3);
    await o(".box.pinned").waitFor();
    await page.mouse.move(5, 845);
    await page.evaluate(() => {
      (document.querySelectorAll(".kpi")[3] as HTMLElement).style.transition = "transform 4s linear";
    });
    const worst = await driftWhile(".kpi:nth-child(4)", 4300, () =>
      page.evaluate(() => {
        (document.querySelectorAll(".kpi")[3] as HTMLElement).style.transform = "translateY(160px)";
      }),
    );
    // Before T-041 the layer stopped at 3 s, and the outline fell 19 px behind.
    expect(worst).toBeLessThan(1);
    await page.evaluate(() => {
      const k = document.querySelectorAll(".kpi")[3] as HTMLElement;
      k.style.transition = "";
      k.style.transform = "";
    });
    await page.keyboard.press("Escape");
  });
});
