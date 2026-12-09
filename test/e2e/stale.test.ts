// A stale take in a real Chrome: a take shows, its file changes on
// disk, and the page shows the original with the change, in place, with no
// error. The fake agent writes the take; nothing leaves this machine.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ThreadState } from "@onsite/core";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, clickLabel, context, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

describe.skipIf(!chrome)("a stale take (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  const o = (sel: string) => page.locator(`${HOST} ${sel}`);
  const h1 = (text: string) =>
    page.waitForFunction((t) => document.querySelector("h1")?.textContent === t, text, { timeout: 10_000 });
  const state = () => route<ThreadState>(page, "GET", "state");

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
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("shows the original with the change on disk, and says why", async () => {
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
      ],
    });
    await route(page, "POST", "ask", { message: "Make the heading clearer", context });
    await h1("Add a customer");
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    const take = (await state()).shown;
    expect(take).not.toBe("");
    // A marker on window: it survives, because nothing reloads the page.
    await page.evaluate(() => {
      (window as unknown as { __marker: number }).__marker = 7;
    });

    // A hand edit, or a git pull, while the take shows.
    const disk = readFileSync(join(app.root, FILE), "utf8");
    writeFileSync(join(app.root, FILE), disk.replace("<h1>New customer</h1>", "<h1>New client</h1>"));

    await h1("New client");
    const s = await state();
    expect(s.shown).toBe("");
    expect(s.takes.find((t) => t.id === take)?.stale).toEqual([FILE]);
    await expect
      .poll(() => o(".toast").textContent(), { timeout: 5000 })
      .toBe("Take 1 was made on an older version of Customers.tsx, so Onsite shows the original.");
    expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(7);
    expect(errors).toEqual([]);
  });

  it("asks in its own card before the stale take shows again, never in a native dialog", async () => {
    const dialogs: string[] = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    const take = (await state()).takes.find((t) => t.stale?.length)!.id;
    const card = o("[data-question]");
    /** The data attributes of the control inside the overlay that has the focus. */
    const focused = (attr: string) =>
      page.evaluate(([h, a]) => document.querySelector(h!)?.shadowRoot?.activeElement?.getAttribute(a!) ?? null, [
        HOST,
        attr,
      ] as const);

    await o("[data-dock]").click();
    // The ask has one take: Original in its take bar goes back to it.
    if (!(await o("[data-takebar]").count())) await clickLabel(o(".flabel"));
    const button = o("[data-takebar] [data-original]");
    await button.click();
    await card.waitFor();
    expect((await card.textContent())?.trim()).toContain(
      "Take 1 was made on an older version of Customers.tsx. Showing it may break the page.",
    );
    // The question sits next to Original, in the window, off the button; the focus is on Show anyway.
    const [c, b] = await Promise.all([card.boundingBox(), button.boundingBox()]);
    expect(c!.x >= 0 && c!.y >= 0 && c!.x + c!.width <= 1280 && c!.y + c!.height <= 860).toBe(true);
    const apart =
      c!.y >= b!.y + b!.height || c!.y + c!.height <= b!.y || c!.x >= b!.x + b!.width || c!.x + c!.width <= b!.x;
    expect(apart).toBe(true);
    expect(await focused("data-question-yes")).toBe("");

    // Escape cancels: the original stays, and the focus goes back to Original.
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "detached" });
    expect(await focused("data-original")).toBe("");
    expect((await state()).shown).toBe("");
    expect(await page.textContent("h1")).toBe("New client");

    // Enter on Show anyway shows the take on the newer code.
    await button.click();
    await card.waitFor();
    await page.keyboard.press("Enter");
    await h1("Add a customer");
    expect((await state()).shown).toBe(take);
    await card.waitFor({ state: "detached" });
    await expect.poll(() => focused("data-original")).toBe("");

    expect(dialogs).toEqual([]);
    expect(errors).toEqual([]);
  });
});
