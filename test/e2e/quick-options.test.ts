// Quick option moves on a take's options, in its message in the ask's
// chat, in a real Chrome with the fake agent. The person presses an arrow
// key four times on the range with no pause, or clicks three choices in a row. Each move writes
// the take's file and sends an HMR update, so a move can land while Vite
// still transforms the one before. After each burst, the page must show
// the last value within a short time. Before the fix,, about one range burst
// in four left the page on an older value until the next move.

import type { OptionValue } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, clickLabel, HOST, launch, settled, startApp } from "./harness.ts";

const FILE = "src/components/CustomerForm.tsx";
const BUTTON = "button[type=submit]";
const SPAN =
  '<span style={{ letterSpacing: "1px" /* onsite:space */, textTransform: "none" /* onsite:case */ }}>Save customer</span>';
const OPTIONS = [
  {
    id: "case",
    label: "Letter case",
    kind: "choice",
    values: [
      { value: "none", label: "As written" },
      { value: "uppercase", label: "Capitals" },
      { value: "lowercase", label: "Small" },
    ],
    default: "none",
  },
  { id: "space", label: "Spacing", kind: "range", min: 1, max: 9, step: 1, unit: "px", default: 1 },
];
/** The bursts on the range. Before the fix, 16 bursts passed together about once in 100 runs. */
const RANGE_BURSTS = 16;
/** The bursts on the choices. */
const CHOICE_BURSTS = 8;
/** How long the page may take to show a burst's last value, in milliseconds. */
const SHOWS_WITHIN = 3000;

describe.skipIf(!chrome)("quick option moves on a take's options (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  let take = "";
  /** The option writes that the page sent and that have no answer yet. */
  let pending = 0;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  /** The letter spacing and the letter case that the page shows on the button. */
  const shows = () =>
    page.evaluate((sel) => {
      const s = getComputedStyle(document.querySelector(`${sel} span`)!);
      return [s.letterSpacing, s.textTransform];
    }, BUTTON);
  /** The value of an option that the take holds. */
  const held = (id: string): OptionValue | undefined =>
    app.core
      .state()
      .takes.find((t) => t.id === take)
      ?.options?.find((x) => x.id === id)?.value;

  /** The values that the take's message shows: it shows each move at once. */
  const onCard = async () =>
    JSON.stringify([
      Number(await o('[data-take-msg].on input[data-option="space"]').inputValue()),
      await o('[data-take-msg].on [data-option="case"][aria-pressed="true"]').getAttribute("data-value"),
    ]);

  /**
   * Waits until the take holds what its message shows, so the last write of
   * the burst has landed, then until the page shows it too. A burst ends on
   * a value that differs from every value before it in the burst.
   */
  const landed = async () => {
    await expect
      .poll(async () => pending === 0 && (await onCard()) === JSON.stringify([held("space"), held("case")]), {
        timeout: SHOWS_WITHIN,
        interval: 20,
      })
      .toBe(true);
    await expect.poll(shows, { timeout: SHOWS_WITHIN, interval: 20 }).toEqual([`${held("space")}px`, held("case")]);
  };

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const isOption = (url: string) => url.endsWith("/__onsite/option");
    page.on("request", (r) => {
      if (isOption(r.url())) pending++;
    });
    page.on("requestfinished", (r) => {
      if (isOption(r.url())) pending--;
    });
    page.on("requestfailed", (r) => {
      if (isOption(r.url())) pending--;
    });
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector(BUTTON);
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  /** Asks once for a take with both options, and waits for its message in the chat. */
  let made: Promise<void> | undefined;
  const ready = () => {
    made ??= (async () => {
      app.script({
        steps: [
          { tool: "src_edit", input: { path: FILE, old: ">Save customer<", new: `>${SPAN}<` } },
          {
            tool: "take_note",
            input: {
              title: "Spacing to try",
              why: "Letter spacing and case to try on the save button.",
              points: ["**Spacing** to tune", "Letter case to try"],
              options: OPTIONS,
            },
          },
        ],
        reply: "Done.",
      });
      await page.click(BUTTON, { modifiers: ["Alt"] });
      await o("[data-quick] textarea").fill("Try spacing");
      await o("[data-quick] [data-send]").click();
      await expect.poll(() => app.core.state().running.length, { timeout: 10_000 }).toBe(0);
      take = app.core.state().takes[0]!.id;
      await expect.poll(shows).toEqual(["1px", "none"]);
      // The label opens the ask's chat, where the take's message holds its options.
      await clickLabel(o(".flabel"));
      await o("[data-take-msg].on .opts").waitFor();
      await settled(o("[data-panel]"));
    })();
    return made;
  };

  it("shows the last value of four quick key presses on the range, every time", async () => {
    await ready();
    const range = o('[data-take-msg].on input[data-option="space"]');
    for (let i = 0; i < RANGE_BURSTS; i++) {
      const before = held("space");
      await range.evaluate((e: HTMLElement) => e.focus({ preventScroll: true }));
      for (let k = 0; k < 4; k++) await page.keyboard.press(i % 2 === 0 ? "ArrowRight" : "ArrowLeft");
      await landed();
      expect(held("space"), `burst ${i + 1} moved the range`).not.toBe(before);
    }
  }, 60_000);

  it("shows the last value of three quick clicks on the choices, every time", async () => {
    await ready();
    // Each burst ends on a value other than the one it starts from: the
    // message sends no write for a click on the value that the take holds.
    const orders = [
      ["uppercase", "none", "lowercase"],
      ["none", "lowercase", "uppercase"],
      ["lowercase", "uppercase", "none"],
    ];
    expect(held("case")).toBe("none");
    for (let i = 0; i < CHOICE_BURSTS; i++) {
      const order = orders[i % orders.length]!;
      for (const v of order) {
        const b = (await o(`[data-take-msg].on [data-option="case"][data-value="${v}"]`).boundingBox())!;
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      }
      await landed();
      expect(held("case"), `burst ${i + 1}`).toBe(order.at(-1));
    }
  }, 60_000);
});
