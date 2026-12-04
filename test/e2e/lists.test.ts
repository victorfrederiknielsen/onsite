// Selections and frames on lists, where many elements share one stamp, the
// gone label and the motion the layer follows, in a
// real Chrome with the fake agent. Each test starts on its own page with no
// open take and no quick chat.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, settled, startApp } from "./harness.ts";

const BADGE = "src/components/StatusBadge.tsx";
const MODAL = "src/components/ui/Modal.tsx";
/** A list page that the tests add to the app copy only, at #/t046. The page calls its controls through `window.__list`. */
const LIST = "src/pages/T046List.tsx";
const LIST_PAGE = `import { useEffect, useState } from "react";

const START = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, name: "Item " + String.fromCharCode(65 + i) }));

export function T046List() {
  const [items, setItems] = useState(START);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(100);
  const [byIndex, setByIndex] = useState(false);
  useEffect(() => {
    (window as unknown as { __list: unknown }).__list = {
      sort: (dir: number) => setItems((xs) => [...xs].sort((a, b) => dir * a.name.localeCompare(b.name))),
      add: (name: string, at: number) =>
        setItems((xs) => [...xs.slice(0, at), { id: 1000 + xs.length, name }, ...xs.slice(at)]),
      filter: setQ,
      page: setPage,
      size: setSize,
      byIndex: setByIndex,
      reset: () => {
        setItems(START);
        setQ("");
        setPage(0);
        setSize(100);
        setByIndex(false);
      },
    };
  }, []);
  const shown = items.filter((x) => x.name.includes(q)).slice(page * size, page * size + size);
  return (
    <>
      <header className="page-head">
        <h1>List</h1>
      </header>
      <ul className="t046-list" style={{ listStyle: "none", padding: 0 }}>
        {shown.map((it, i) => (
          <li key={byIndex ? i : it.id} className="t046-item" style={{ padding: "6px 12px", width: 300 }}>
            {it.name}
          </li>
        ))}
      </ul>
    </>
  );
}
`;
/** Adds the list page to the app copy, at #/t046. */
const addList = (root: string) => {
  writeFileSync(join(root, LIST), LIST_PAGE);
  const file = join(root, "src", "App.tsx");
  const app = readFileSync(file, "utf8")
    .replace(
      'import { Team } from "./pages/Team";',
      'import { Team } from "./pages/Team";\nimport { T046List } from "./pages/T046List";',
    )
    .replace(
      '{ pattern: "search", Page: Search, nav: "" },',
      '{ pattern: "search", Page: Search, nav: "" },\n  { pattern: "t046", Page: T046List, nav: "" },',
    );
  if (!app.includes("T046List")) throw new Error("The list page did not go into App.tsx");
  writeFileSync(file, app);
};
const ITEMS = ".t046-item";
const ROWS = "table.breakdown tbody tr";
/** The customer link in each row of the report's breakdown: one stamp for every row. */
const LINKS = `${ROWS} a`;
/** The customer's name in each row of the customer list: one stamp for every row. */
const NAMES = ".customer-cell strong";

describe.skipIf(!chrome)("selections and frames on lists (real Chrome)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  const idle = () => expect.poll(async () => (await state()).running.length, { timeout: 15_000 }).toBe(0);
  /** Skips every open take, so the next test starts with no frame. */
  const skipAll = async () => {
    for (const t of (await state()).takes.filter((x) => x.state === "open"))
      await route(page, "POST", "skip", { take: t.id });
    await expect.poll(() => o(".flabel").count()).toBe(0);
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

  /** Calls a control of the list page. */
  const list = (fn: string, ...args: unknown[]) =>
    page.evaluate(
      ([f, a]) =>
        (window as unknown as { __list: Record<string, (...x: unknown[]) => void> }).__list[f as string]!(
          ...(a as unknown[]),
        ),
      [fn, args] as const,
    );

  beforeAll(async () => {
    app = await startApp({ prepare: addList });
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
    // Before the fix, the frame stayed on the three overdue badges.
    expect(painted.at(-1)).toBe(`${all}/${all}`);
    expect(painted.filter((x) => x.startsWith(`${all}/`) && x !== `${all}/${all}`)).toEqual([]);
    await skipAll();
  });

  it("keeps the selected ask's label when a take removes its element, and hides it when its modal closes (D2-8)", async () => {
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
    // The new ask is selected, and its card opens. Escape in the card closes it, so it covers nothing of the
    // modal; the ask stays selected, and its label shows.
    await o(".tcard").waitFor();
    await o(".tcard").focus();
    await page.keyboard.press("Escape");
    await expect.poll(() => o(".tcard").count()).toBe(0);
    expect(await page.locator(".modal").count()).toBe(1);
    await page.mouse.move(5, 845);
    const label = () =>
      page.evaluate((h) => {
        const b = document.querySelector(h)!.shadowRoot!.querySelector<HTMLElement>(".flabel");
        return b ? !b.hidden : null;
      }, HOST);
    await expect.poll(label).toBe(true);
    // The modal closes on the same address: before the fix, the label stayed over the page.
    await page.locator(".modal .icon-button").click();
    await expect.poll(() => page.locator(".modal").count()).toBe(0);
    await expect.poll(label).toBe(false);
    // The modal opens again: the frame and its label are back.
    await page.getByRole("button", { name: "Record payment" }).click();
    await page.waitForSelector(".modal h2");
    await expect.poll(label).toBe(true);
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
    // Before the fix, the outline sat 20 px off for 330 ms.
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
    // Before the fix, the layer placed on every frame: about 60 times a second.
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
    // Before the fix, the layer stopped at 3 s, and the outline fell 19 px behind.
    expect(worst).toBeLessThan(1);
    await page.evaluate(() => {
      const k = document.querySelectorAll(".kpi")[3] as HTMLElement;
      k.style.transition = "";
      k.style.transform = "";
    });
    await page.keyboard.press("Escape");
  });

  /** Starts a test on the list page: 15 items keyed by id, A to O. */
  const startList = async () => {
    // Another page: the list page mounts again and gives its new controls. The same page keeps its controls.
    await page.evaluate(() => {
      if (location.hash !== "#/t046") delete (window as unknown as { __list?: unknown }).__list;
    });
    await start("/t046", ITEMS);
    await page.waitForFunction(() => "__list" in window);
    await list("reset");
    await expect.poll(() => page.locator(ITEMS).count()).toBe(15);
  };

  it("brings a selection back after a typed filter narrows the list, takes its row away and clears (D3-1)", async () => {
    await start("/customers", NAMES);
    const okafor = (await page.locator(NAMES).allTextContents()).indexOf("Okafor Legal LLP");
    await altClick(NAMES, okafor);
    await typeQuick("Make this bold");
    // Typed letter by letter: the list narrows to the selected row, then has no row.
    const field = page.locator('input[type="search"].input');
    await field.focus();
    await page.keyboard.type("oka", { delay: 50 });
    await expect.poll(() => page.locator(NAMES).count()).toBe(1);
    await expect.poll(() => outlines(NAMES)).toEqual(["Okafor Legal LLP"]);
    await page.keyboard.type("x");
    await expect.poll(() => page.locator(NAMES).count()).toBe(0);
    await expect.poll(() => outlines(NAMES)).toEqual(["hidden"]);
    expect((await quick()).shows).toBe("hidden");
    // Cleared: before the fix, the selection never came back.
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await expect.poll(() => outlines(NAMES)).toEqual(["Okafor Legal LLP"]);
    expect((await quick()).shows).toBe("visible");
    expect(await o("[data-quick] textarea").inputValue()).toBe("Make this bold");
    // A second Alt-click on the row leaves it out: before the fix, it added a second selection.
    await altClick(NAMES, okafor);
    await expect.poll(() => o(".box.pinned").count()).toBe(0);
  });

  it("brings both selections of one list back after a filter keeps one, then takes both away (D3-1)", async () => {
    await startList();
    // With the panel open, the quick chat does not cover the items.
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    await altClick(ITEMS, 1);
    await altClick(ITEMS, 3);
    await expect.poll(() => outlines(ITEMS)).toEqual(["Item B", "Item D"]);
    await list("filter", "Item D");
    await expect.poll(() => outlines(ITEMS)).toEqual(["hidden", "Item D"]);
    await list("filter", "zzz");
    await expect.poll(() => outlines(ITEMS)).toEqual(["hidden", "hidden"]);
    await list("filter", "");
    await expect.poll(() => outlines(ITEMS)).toEqual(["Item B", "Item D"]);
    await o('[aria-label="Leave out element 2"]').click();
    await o('[aria-label="Leave out element 1"]').click();
    await o("[data-dock]").click();
  });

  it("does not take the one other item of a list that a filter made that short (D3-3)", async () => {
    await startList();
    await altClick(ITEMS, 6);
    await expect.poll(() => outlines(ITEMS)).toEqual(["Item G"]);
    await list("filter", "Item G");
    await expect.poll(() => page.locator(ITEMS).count()).toBe(1);
    await expect.poll(() => outlines(ITEMS)).toEqual(["Item G"]);
    await list("filter", "Item H");
    await expect.poll(() => page.locator(ITEMS).first().textContent()).toBe("Item H");
    // Before the fix, the selection moved to Item H, and stayed there.
    await expect.poll(() => outlines(ITEMS)).toEqual(["hidden"]);
    await list("filter", "");
    await expect.poll(() => outlines(ITEMS)).toEqual(["Item G"]);
    await page.keyboard.press("Escape");
  });

  it("hides a selection whose element shows another item of a list keyed by index, until its item is back (D3-2)", async () => {
    await startList();
    await list("byIndex", true);
    await list("size", 5);
    await expect.poll(() => page.locator(ITEMS).count()).toBe(5);
    await altClick(ITEMS, 1);
    await typeQuick("Make this bold");
    await expect.poll(() => outlines(ITEMS)).toEqual(["Item B"]);
    // The next page: React keeps the elements and changes their words. Before the fix, the selection moved to Item G.
    await list("page", 1);
    await expect.poll(() => page.locator(ITEMS).nth(1).textContent()).toBe("Item G");
    await expect.poll(() => outlines(ITEMS)).toEqual(["hidden"]);
    expect((await quick()).shows).toBe("hidden");
    await list("page", 0);
    await expect.poll(() => outlines(ITEMS)).toEqual(["Item B"]);
    await expect.poll(async () => (await quick()).shows).toBe("visible");
    // A sort keeps the elements too. Before the fix, the selection moved to Item N.
    await list("sort", -1);
    await expect.poll(() => outlines(ITEMS)).toEqual(["hidden"]);
    await list("sort", 1);
    await expect.poll(() => outlines(ITEMS)).toEqual(["Item B"]);
    await page.keyboard.press("Escape");
  });

  it("moves the hover box to the item under a still pointer when the list moves, and Alt-click selects it (D3-6)", async () => {
    /** The item that the hover box outlines: the one that shares the most area with it. */
    const hovered = () =>
      page.evaluate(
        ([h, s]) => {
          const box = document.querySelector(h!)!.shadowRoot!.querySelector<HTMLElement>(".box.hover");
          if (!box || box.hidden) return null;
          const r = box.getBoundingClientRect();
          const on = [...document.querySelectorAll(s!)].find((e) => {
            const q = e.getBoundingClientRect();
            return Math.abs(q.top - (r.top + 4)) < 1 && Math.abs(q.left - (r.left + 4)) < 1;
          });
          return on?.textContent ?? "?";
        },
        [HOST, ITEMS],
      );
    for (const [change, under] of [
      [() => list("add", "Item New", 0), "Item B"],
      [() => list("sort", -1), "Item M"],
    ] as const) {
      await startList();
      const c = (await page.locator(ITEMS).nth(2).boundingBox())!;
      await page.mouse.move(c.x + 100, c.y + c.height / 2);
      await page.keyboard.down("Alt");
      await expect.poll(hovered).toBe("Item C");
      // The pointer stands still while the app moves the items under it.
      await change();
      await expect.poll(hovered).toBe(under);
      await page.mouse.down();
      await page.mouse.up();
      await page.keyboard.up("Alt");
      await expect.poll(() => outlines(ITEMS)).toEqual([under]);
      await page.keyboard.press("Escape");
    }
  });

  it("frames every item of a list of 40 (MAX_PER_MARK)", async () => {
    await startList();
    for (let i = 0; i < 25; i++) await list("add", `Extra ${String(i).padStart(2, "0")}`, 15 + i);
    await expect.poll(() => page.locator(ITEMS).count()).toBe(40);
    app.script({
      steps: [{ tool: "src_edit", input: { path: LIST, old: "{it.name}\n", new: "{it.name} ·\n" } }],
      reply: "Done.",
    });
    await altClick(ITEMS, 1);
    await typeQuick("Add a dot");
    await page.keyboard.press("Control+Enter");
    await page.waitForFunction(() => document.querySelector(".t046-item")?.textContent?.endsWith("·"));
    await idle();
    await page.mouse.move(5, 845);
    // Before the fix, a frame outlined 30 items at most.
    await expect.poll(() => o(".box.frame").count()).toBe(40);
    await skipAll();
  });
});
