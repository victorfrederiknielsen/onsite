// The side-by-side page in a real Chrome, with the fake agent: the app in a
// frame and the chat in a column beside it. The overlay in the frame draws
// the page layer and docks its panel in the column. A selection in the
// frame lands in the column's composer, an ask from the column changes the
// frame, the size presets size the frame and stay in the prefs, a look is
// the frame's picture, the keys work in both documents, and Back to the
// page opens the normal page. Offline: nothing leaves this machine.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { jpegSize, type Prefs, type ThreadState } from "@onsite/core";
import type { Browser, FrameLocator, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

describe.skipIf(!chrome)("the side-by-side page (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  /** A part of the studio page. Playwright's CSS selectors reach into the open shadow roots. */
  const s = (sel: string): Locator => page.locator(`onsite-studio ${sel}`);
  /** A part of the docked panel, in the studio's chat column. */
  const deck = (sel: string): Locator => page.locator(`onsite-deck ${sel}`);
  const app$ = (): FrameLocator => page.frameLocator("onsite-studio iframe[data-frame]");
  const h1 = (text: string) => expect.poll(() => app$().locator("h1").textContent(), { timeout: 10_000 }).toBe(text);
  const state = () => route<ThreadState>(page, "GET", "state");
  const idle = () => expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
  const frameBox = () =>
    s("iframe[data-frame]").evaluate((f: HTMLIFrameElement) => ({
      w: f.contentDocument!.documentElement.clientWidth,
      h: f.contentDocument!.documentElement.clientHeight,
    }));

  beforeAll(async () => {
    app = await startApp({ looks: true });
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${app.url}/__onsite/studio?path=${encodeURIComponent("/#/customers/new")}`);
    await app$().locator("input[name=company]").waitFor();
    await deck("[data-panel]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("holds the app in a frame and docks the panel in the column, with no dock and no panel over the app", async () => {
    expect(await s("[data-path]").inputValue()).toBe("/#/customers/new");
    // The column holds the panel, full height, and the loading words are gone.
    const column = (await s("[data-column]").boundingBox())!;
    const panel = (await deck("[data-panel]").boundingBox())!;
    // The column's left border is the only gap.
    expect(Math.abs(panel.x - column.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(panel.height - column.height)).toBeLessThanOrEqual(1);
    expect(column.width).toBeGreaterThan(380);
    expect(await s("[data-wait]").isHidden()).toBe(true);
    // The overlay in the frame draws only the page layer: no dock and no panel.
    await app$().locator(`${HOST} .ui`).first().waitFor({ state: "attached" });
    expect(await app$().locator(`${HOST} [data-dock]`).count()).toBe(0);
    expect(await app$().locator(`${HOST} [data-panel]`).count()).toBe(0);
    expect(await deck("[data-dock]").count()).toBe(0);
    // The header holds no drag handle and no close button.
    expect(await deck("[data-close]").count()).toBe(0);
    expect(await deck("[data-deck-head] [data-select]").count()).toBe(1);
    // Fit: the frame fills the stage, at full scale.
    expect(await s("[data-preset=fit]").getAttribute("aria-pressed")).toBe("true");
    expect(await s("[data-zoom]").textContent()).toBe("");
    expect(await s("[data-sizeline]").textContent()).toMatch(/^\d+ × \d+ · Fit$/);
  });

  it("selects an element in the frame into the column's composer, and an ask from the column changes the frame", async () => {
    app.script({
      steps: [
        { text: "I'll make the heading say what to do." },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
      ],
    });
    // Alt-click in the frame: the docked panel takes the selection, as an open panel does; no quick chat opens.
    await app$()
      .locator("h1")
      .click({ modifiers: ["Alt"] });
    await expect.poll(() => deck(".composer .chip").count()).toBe(1);
    expect(await app$().locator(`${HOST} [data-quick]`).count()).toBe(0);
    await deck("textarea").fill("Make the heading clearer");
    await deck("[data-send]").click();
    await h1("Add a customer");
    await idle();
    // The ask carried the frame's element.
    const st = await state();
    expect(st.entries[0]?.selection?.[0]?.src).toMatch(/^src\/pages\/Customers\.tsx:\d+:\d+$/);
    expect(readFileSync(join(app.root, FILE), "utf8")).toContain("<h1>New customer</h1>");
    // The new ask's chat: its header goes back to the list of asks and names the ask. The take bar under it
    // holds the take's controls, as on a normal page: Original, Skip and Keep. One take: no tabs, and one
    // version: no version.
    await deck("[data-takebar] [data-original]").waitFor();
    expect(await deck("[data-deck-head] [data-back-list]").count()).toBe(1);
    expect(await deck("[data-deck-head] .dtitle").textContent()).toBe(st.asks[0]?.title);
    expect(await deck("[data-deck-head] [data-original]").count()).toBe(0);
    expect(await deck("[data-takebar] [data-keep]").count()).toBe(1);
    expect(await deck("[data-takebar] [data-skip]").count()).toBe(1);
    expect(await deck("[data-takebar] [data-take-tab]").count()).toBe(0);
    expect(await deck("[data-takebar] [data-version]").count()).toBe(0);
    // The frame draws the ask's frame and label on its element, and no card.
    await app$().locator(`${HOST} .flabel`).first().waitFor();
    expect(await app$().locator(`${HOST} .tcard`).count()).toBe(0);
    expect(await app$().locator(`${HOST} [data-original]`).count()).toBe(0);
    expect(await app$().locator(`${HOST} [data-keep]`).count()).toBe(0);
  });

  it("works the keys with the focus in the column or in the frame", async () => {
    // ⌥O with the focus in the column's text: the frame shows the original, and again the take.
    await deck("textarea").focus();
    await page.keyboard.press("Alt+KeyO");
    await h1("New customer");
    // ⌥O with the focus in the frame's page.
    await app$()
      .locator("main")
      .first()
      .click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Alt+KeyO");
    await h1("Add a customer");
    // Escape in the column leaves the docked panel open.
    await deck("textarea").focus();
    await page.keyboard.press("Escape");
    expect(await deck("[data-panel]").count()).toBe(1);
  });

  it("docks the panel of the new page after a reload in the frame, and only that one hears the keys", async () => {
    const old = await deck("[data-panel]").elementHandle();
    await s("[data-reload]").click();
    await expect.poll(() => old!.evaluate((el) => el.isConnected)).toBe(false);
    await deck("[data-panel]").waitFor();
    expect(await page.locator("onsite-deck").count()).toBe(1);
    await h1("Add a customer");
    // One ⌥O, one switch: the unloaded page's overlay no longer listens to the studio.
    await deck("textarea").focus();
    await page.keyboard.press("Alt+KeyO");
    await h1("New customer");
    await page.waitForTimeout(300);
    expect(await app$().locator("h1").textContent()).toBe("New customer");
    await page.keyboard.press("Alt+KeyO");
    await h1("Add a customer");
  });

  it("sizes the frame with the presets and the fields, scales a large frame down, and keeps the size in the prefs", async () => {
    await s("[data-preset=phone]").click();
    await expect.poll(frameBox).toEqual({ w: 390, h: 844 });
    expect(await s("[data-sizeline]").textContent()).toBe("390 × 844 · Phone");
    expect(await s("[data-w]").inputValue()).toBe("390");
    await expect.poll(async () => (await route<Prefs>(page, "GET", "prefs")).viewport).toEqual({ preset: "phone" });
    // 844 is taller than the stage: the frame scales down, and the bar shows the zoom.
    expect(await s("[data-zoom]").textContent()).toMatch(/^\d+%$/);
    const scaled = (await s("[data-box]").boundingBox())!;
    expect(scaled.height).toBeLessThan(844);

    // A custom size from the fields.
    await s("[data-w]").fill("700");
    await s("[data-h]").fill("500");
    await s("[data-h]").press("Enter");
    await expect.poll(frameBox).toEqual({ w: 700, h: 500 });
    expect(await s("[data-sizeline]").textContent()).toBe("700 × 500 · Custom");
    expect(await s("[data-zoom]").textContent()).toBe("");
    await expect.poll(async () => (await route<Prefs>(page, "GET", "prefs")).viewport).toEqual({ w: 700, h: 500 });

    // A drag of the right handle: the frame grows on both sides, by twice the move.
    const handle = (await s("[data-handle=right]").boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2 + 50, handle.y + handle.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(frameBox).toEqual({ w: 800, h: 500 });
    expect(await s("[data-w]").inputValue()).toBe("800");
    await expect.poll(async () => (await route<Prefs>(page, "GET", "prefs")).viewport).toEqual({ w: 800, h: 500 });

    // A new studio page starts at the kept size.
    const again = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await again.goto(`${app.url}/__onsite/studio?path=/`);
    await expect.poll(() => again.locator("onsite-studio [data-sizeline]").textContent()).toBe("800 × 500 · Custom");
    await again.close();
  });

  it("answers a look from the frame, at the frame's size, not from the studio page", async () => {
    app.script({ steps: [{ tool: "page_look", input: {} }] });
    const src = (await state()).entries[0]!.selection![0]!.src;
    await route(page, "POST", "ask", {
      message: "Look",
      context: {
        selection: [{ src }],
        page: { route: "/", title: "t", viewport: { w: 1, h: 1 }, scheme: "light", outline: "", text: "", cut: false },
      },
    });
    await idle();
    const st = await state();
    const steps = st.entries.filter((e) => e.who === "person").at(-1)!.steps!;
    const look = steps.find((x) => x.tool === "page_look" && x.shots?.length)!;
    expect(look.missed).toBeUndefined();
    const shot = look.shots!.find((x) => x.kind === "page")!;
    const jpeg = readFileSync(join(app.root, ".onsite", "looks", shot.file));
    // The frame's page, 800 × 500, not the studio's window of 1440 × 900.
    expect(jpegSize(jpeg)).toEqual({ w: 800, h: 500 });
    expect(app.agent.calls.at(-1)!.ask.look?.text).toContain("800 × 500 CSS px");
  });

  it("keeps the take from the chat's take bar, and says so in the column", async () => {
    await deck("[data-takebar] [data-keep]").click();
    await expect.poll(() => readFileSync(join(app.root, FILE), "utf8")).toContain("<h1>Add a customer</h1>");
    const toast = deck("[data-toast] .toast");
    await toast.waitFor();
    expect(await toast.textContent()).toContain("Kept");
    const box = (await toast.boundingBox())!;
    const column = (await s("[data-column]").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(column.x);
    expect(box.x + box.width).toBeLessThanOrEqual(column.x + column.width);
    // No open take: the header holds no take controls.
    await expect.poll(() => deck("[data-deck-head] .dctl").count()).toBe(0);
  });

  it("opens the frame's page as the normal page with Back to the page, and comes back with Side by side", async () => {
    await s("[data-back]").click();
    await page.waitForURL((u) => !u.pathname.startsWith("/__onsite/"));
    expect(new URL(page.url()).hash).toBe("#/customers/new");
    const o = (sel: string) => page.locator(`${HOST} ${sel}`);
    await o("[data-dock]").waitFor();
    // The menu's Side by side opens the studio on this page.
    await o("[data-dock]").click({ button: "right" });
    await o("[data-menu] [data-mkey='item:studio']").click();
    await page.waitForURL((u) => u.pathname === "/__onsite/studio");
    expect(new URL(page.url()).searchParams.get("path")).toBe("/#/customers/new");
    await deck("[data-panel]").waitFor();
    expect(errors).toEqual([]);
  });
});
