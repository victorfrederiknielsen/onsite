// The milestone flow through the real overlay, in a real Chrome, with the
// fake agent: select and ask, stream, flash, switch, keep, undo, takes,
// skip, comments, the Alt view, the changes view and the export. Crash
// recovery is in recovery.test.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

describe.skipIf(!chrome)("the milestone flow through the overlay (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const h1 = (text: string) => page.waitForFunction((t) => document.querySelector("h1")?.textContent === t, text);
  const typed = () => page.evaluate(() => (document.querySelector("input[name=company]") as HTMLInputElement).value);
  const marker = () => page.evaluate(() => (window as unknown as { __marker?: number }).__marker);
  const disk = () => readFileSync(join(app.root, FILE), "utf8");
  const state = () => route<ThreadState>(page, "GET", "state");
  const idle = () => expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
  /** A control in the card of the selected ask: a take's tab by its number, Original, Keep or Skip. */
  const tab = (no: number) => o(`[data-takebar] [data-take-tab="${no}"]`);
  const original = () => o("[data-takebar] [data-original]");
  const ask = async (text: string) => {
    await o("textarea").fill(text);
    await o("[data-send]").click();
  };

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
    // Typed text and a marker on window: both survive every switch, because nothing reloads the page.
    await page.fill("input[name=company]", "Ada & Partners");
    await page.evaluate(() => {
      (window as unknown as { __marker: number }).__marker = 42;
    });
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("selects an element, asks, streams the reply and pulses the frame on the write", async () => {
    app.script({
      steps: [
        { text: "I'll make the heading say what to do." },
        { wait: 300 },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
        { wait: 300 },
        { text: " Done." },
      ],
    });
    // Alt-click selects the heading and opens the quick chat beside it. With one element it shows no chip;
    // the text's label names the element.
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick]").waitFor();
    expect(await o("[data-quick] .chip").count()).toBe(0);
    expect(await o("[data-quick] textarea").getAttribute("aria-label")).toMatch(/^Message to Onsite about /);
    // ⌘⇧↵ opens the chat: the panel takes over the selection, with the element as a chip.
    await o("[data-quick] textarea").press("ControlOrMeta+Shift+Enter");
    await o("[data-panel]").waitFor();
    await expect.poll(() => o(".composer .chip").count()).toBe(1);
    await ask("Make the heading clearer");
    // The reply streams while the run works.
    await expect.poll(() => o("[data-live]").textContent(), { timeout: 5000 }).toContain("heading say what to do");
    await h1("Add a customer");
    // The write lands inside the selected heading: its frame pulses, and nothing outlines the change.
    await o("[data-pulse]").first().waitFor();
    await idle();
    await expect.poll(() => o(".reply").last().textContent()).toContain("Done.");
    // The new ask is selected: the panel shows its chat, with the take bar under the header. No card on the page.
    await o("[data-takebar]").waitFor();
    expect(await o(".tcard").count()).toBe(0);
    expect(await o("[data-takebar] [data-take-tab]").count()).toBe(0);
    expect(await original().getAttribute("aria-pressed")).toBe("false");
    expect(await o("[data-takebar] [data-keep]").getAttribute("aria-label")).toBe("Keep take 1");
    // The ask carried the selection as its page context.
    const s = await state();
    expect(s.entries[0]?.selection?.[0]?.src).toMatch(/^src\/pages\/Customers\.tsx:\d+:\d+$/);
    expect(disk()).toContain("<h1>New customer</h1>");
    expect(await typed()).toBe("Ada & Partners");
    expect(await marker()).toBe(42);
  });

  it("switches to the original and back from the take bar", async () => {
    await original().click();
    await h1("New customer");
    await original().click();
    await h1("Add a customer");
    expect(await typed()).toBe("Ada & Partners");
    expect(await marker()).toBe(42);
  });

  it("shows what the take changed while Alt is held", async () => {
    await page.mouse.move(600, 400);
    await page.keyboard.down("Alt");
    await o(".altlabel").first().waitFor();
    expect(await o(".box.alt").count()).toBeGreaterThan(0);
    await page.keyboard.up("Alt");
    await expect.poll(() => o(".altlabel").count()).toBe(0);
  });

  it("keeps the take on disk with nothing new in view, then undoes it", async () => {
    await o("[data-takebar] [data-keep]").click();
    await expect.poll(disk).toContain("<h1>Add a customer</h1>");
    // The ask is done: its take bar and its label go.
    await expect.poll(() => o("[data-takebar]").count()).toBe(0);
    await expect.poll(() => o("[data-flabel]").count()).toBe(0);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.querySelector("h1")?.textContent)).toBe("Add a customer");
    await o("[role=log]").getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(disk).toContain("<h1>New customer</h1>");
    await h1("New customer");
    expect(await marker()).toBe(42);
  });

  it("makes two takes, switches between them and skips one", async () => {
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take one</h1>", take: 1 } },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take two</h1>", take: 2 } },
      ],
    });
    // Back on the list of asks, the composer starts a new ask. The takes button steps 1, 2, 3.
    await o("[data-back-list]").click();
    await o("[data-asks]").waitFor();
    await o("[data-panel] [data-takes]").click();
    await expect.poll(() => o("[data-panel] [data-takes]").getAttribute("data-n")).toBe("2");
    await ask("Two ideas for the heading");
    await idle();
    // The first ask's take came back with the undo. The new ask numbers its takes from 1 again,
    // and its card shows its takes as tabs. The panel shows its chat, named by its title.
    await h1("Take one");
    await expect.poll(() => o(".head h2").textContent()).toBe("Two ideas for");
    await tab(2).click();
    await h1("Take two");
    // Original is a toggle apart from the takes: it shows the disk, then goes back to take 2.
    await original().click();
    await h1("New customer");
    await original().click();
    await h1("Take two");
    await o("[data-takebar] [data-skip]").click();
    await h1("New customer");
    // The skipped take keeps its place in the card, struck through and off.
    await expect.poll(() => tab(2).getAttribute("aria-label")).toBe("Take 2 · skipped");
    expect(await tab(2).getAttribute("aria-disabled")).toBe("true");
    const s = await state();
    expect(s.takes.map((t) => [t.of === s.entries[0]?.id ? "ask 1" : "ask 2", t.no, t.state])).toEqual([
      ["ask 1", 1, "open"],
      ["ask 2", 1, "open"],
      ["ask 2", 2, "skipped"],
    ]);
    expect(await marker()).toBe(42);
  });

  it("pins a comment from the quick chat, lists it in the changes view, and exports a prompt", async () => {
    // Close the panel: an Alt-click then opens the quick chat.
    await o("[data-dock]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick]").waitFor();
    await o("[data-quick] textarea").fill("Make this friendlier");
    // ⌥↵ pins: the card closes, a numbered pin stays, and no run starts.
    const runs = (await state()).entries.length;
    await o("[data-quick] textarea").press("Alt+Enter");
    await o(".cpin").first().waitFor();
    await expect.poll(() => o("[data-quick]").count()).toBe(0);
    expect(await o(".toast").textContent()).toBe("Comment 1 pinned · it starts no run");
    const s = await state();
    expect(s.entries).toHaveLength(runs);
    expect(s.comments.map((c) => c.text)).toEqual(["Make this friendlier"]);
    // Alt in ⌥↵ is part of a shortcut: it neither opens the panel nor shows the Alt view.
    await page.waitForTimeout(500);
    expect(await o("[data-panel]").count()).toBe(0);
    expect(await o(".altlabel").count()).toBe(0);
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();

    // No tabs: Changes and Export open from the ⋯ menu, over the thread.
    expect(await o("[role=tab]").count()).toBe(0);
    const menuItem = async (name: string) => {
      await o("[data-panel] [data-menu-button]").click();
      await o("[data-menu]").getByRole("menuitem", { name }).click();
    };
    await o("[data-panel] [data-menu-button]").click();
    // The Changes item counts the changes: one file and one comment.
    await expect
      .poll(() =>
        o("[data-menu]")
          .getByRole("menuitem", { name: /Changes/ })
          .locator(".mhint")
          .textContent(),
      )
      .toBe("2");
    await o("[data-menu]")
      .getByRole("menuitem", { name: /Changes/ })
      .click();
    await expect.poll(() => o("[data-vhead] h2").textContent()).toBe("Changes");
    await o(".fname").filter({ hasText: "Customers.tsx" }).first().waitFor();
    await expect.poll(() => o("#os-view").textContent()).toContain("Make this friendlier");
    // The back arrow goes to the ask's chat.
    await o("[data-vhead]").getByRole("button", { name: "Back to the chat" }).click();
    await o("[data-panel] [role=log]").waitFor();
    expect(await o("[data-vhead]").count()).toBe(0);

    await menuItem("Export");
    await expect.poll(() => o("[data-vhead] h2").textContent()).toBe("Export");
    const prompt = o('pre[aria-label="The prompt"]');
    await expect.poll(() => prompt.textContent(), { timeout: 5000 }).toContain(FILE);
    expect(await prompt.textContent()).toContain("Make this friendlier");
    // Escape goes back to the chat, and the panel stays open.
    await o("textarea").first().focus();
    await page.keyboard.press("Escape");
    await o("[data-panel] [role=log]").waitFor();
    expect(await o("[data-vhead]").count()).toBe(0);
    expect(await o("[data-panel]").count()).toBe(1);
    expect(await marker()).toBe(42);
  });
});
