// The milestone flow in a real Chrome, with the fake agent: ask, stream,
// flash, switch, keep, undo, takes, skip, comments, the changes view and the
// export. The page calls the routes as the overlay does and listens to
// Vite's WebSocket through a hot context. The steps that need the overlay's
// own UI wait for T-004 and are marked skip.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ChangeResponse, ChangesView, ExportResponse, FlashEvent, TextEvent, ThreadState } from "@onsite/core";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, context, events, launch, listen, route, startApp, watchPage } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

describe.skipIf(!chrome)("the milestone flow (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  let take1 = "";

  const h1 = () => page.evaluate(() => document.querySelector("h1")?.textContent);
  const typed = () => page.evaluate(() => (document.querySelector("input[name=company]") as HTMLInputElement).value);
  const marker = () => page.evaluate(() => (window as unknown as { __marker?: number }).__marker);
  const disk = () => readFileSync(join(app.root, FILE), "utf8");
  const state = () => route<ThreadState>(page, "GET", "state");

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await watchPage(page);
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await listen(page);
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

  it("asks, streams the reply, and lands each write by HMR with a flash", async () => {
    app.script({
      steps: [
        { text: "I'll make the heading say what to do." },
        { wait: 60 },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
        { wait: 60 },
        { text: " Done." },
      ],
    });
    const { run } = await route<{ run: string }>(page, "POST", "ask", { message: "Clearer heading", context });
    take1 = `${run}-1`;
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Add a customer");
    await expect.poll(async () => (await state()).running).toBe("");
    const texts = await events<TextEvent>(page, "onsite:text");
    expect(texts.at(-1)?.text).toContain("Done.");
    const flashes = await events<FlashEvent>(page, "onsite:flash");
    expect(flashes.map((f) => f.path)).toEqual([FILE]);
    expect(flashes[0]?.marks.stamps.some((s) => s.startsWith(`${FILE}:`))).toBe(true);
    expect((await state()).shown).toBe(take1);
    expect(disk()).toContain("<h1>New customer</h1>");
    expect(await typed()).toBe("Ada & Partners");
    expect(await marker()).toBe(42);
  });

  it("switches to the original and back by HMR", async () => {
    const out = await route<{ files: string[] }>(page, "POST", "show", { take: "" });
    expect(out.files).toEqual([FILE]);
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "New customer");
    await route(page, "POST", "show", { take: take1 });
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Add a customer");
    expect(await typed()).toBe("Ada & Partners");
    expect(await marker()).toBe(42);
  });

  it("keeps the take on disk with nothing new in view, then undoes it", async () => {
    const kept = await route<ChangeResponse>(page, "POST", "keep", { take: take1 });
    expect(disk()).toContain("<h1>Add a customer</h1>");
    expect(await h1()).toBe("Add a customer");
    await route(page, "POST", "undo", { change: kept.change });
    expect(disk()).toContain("<h1>New customer</h1>");
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "New customer");
    expect(await marker()).toBe(42);
  });

  it("makes two takes, shows the first, and skips the second", async () => {
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take one</h1>", take: 1 } },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take two</h1>", take: 2 } },
      ],
    });
    const { run } = await route<{ run: string }>(page, "POST", "ask", { message: "Two ideas", count: 2, context });
    await expect.poll(async () => (await state()).running).toBe("");
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Take one");
    await route(page, "POST", "show", { take: `${run}-2` });
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "Take two");
    await route(page, "POST", "skip", { take: `${run}-2` });
    await page.waitForFunction(() => document.querySelector("h1")?.textContent === "New customer");
    const s = await state();
    expect(s.takes.find((t) => t.id === `${run}-2`)?.state).toBe("skipped");
    expect(s.takes.find((t) => t.id === `${run}-1`)?.state).toBe("open");
    expect(await marker()).toBe(42);
  });

  it("pins a comment, lists the changes and exports a prompt", async () => {
    const { id } = await route<{ id: string }>(page, "POST", "comment", {
      text: "Make this friendlier",
      stamp: { src: `${FILE}:7:9`, comp: "Customers" },
    });
    await route(page, "POST", "resolve", { id, resolved: false });
    const changes = await route<ChangesView>(page, "GET", "changes");
    expect(changes.groups.flatMap((g) => g.files.map((f) => f.path))).toContain(FILE);
    const open = (await state()).takes.filter((t) => t.state === "open").map((t) => t.id);
    const out = await route<ExportResponse>(page, "POST", "export", { takes: open, comments: [id] });
    expect(out.markdown).toContain(FILE);
    expect(out.markdown).toContain("Make this friendlier");
    expect(await page.evaluate(() => (window as unknown as { __changed: string[] }).__changed)).not.toContain(
      "data-onsite-src on H1",
    );
  });

  it.skip("recovers after a crash of the dev server during a run (needs a restart harness)", () => {});
  it.skip("selects an element, asks from the overlay's panel and sees the reply stream (T-004)", () => {});
  it.skip("switches takes from the overlay's take bar and its Alt view menu (T-004)", () => {});
  it.skip("keeps, skips and undoes from the overlay's buttons (T-004)", () => {});
  it.skip("pins a comment, opens the changes view and copies the export from the overlay (T-004)", () => {});
});
