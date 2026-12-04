// The take's controls in the side-by-side page's chat header, in a real
// Chrome with the fake agent: with two takes, the header has their tabs;
// a message to the ask makes the take's next version, and the header's
// version opens the list of versions under it. The card in the frame does
// not repeat these controls. Offline: nothing leaves this machine.

import type { ThreadState } from "@onsite/core";
import type { Browser, FrameLocator, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

describe.skipIf(!chrome)("the take's controls in the side-by-side page (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const deck = (sel: string): Locator => page.locator(`onsite-deck ${sel}`);
  const app$ = (): FrameLocator => page.frameLocator("onsite-studio iframe[data-frame]");
  const state = () => route<ThreadState>(page, "GET", "state");
  const h1 = (text: string) => expect.poll(() => app$().locator("h1").textContent(), { timeout: 10_000 }).toBe(text);
  const idle = () => expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${app.url}/__onsite/studio?path=${encodeURIComponent("/#/customers/new")}`);
    await app$().locator("input[name=company]").waitFor();
    await deck("[data-panel]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("shows the takes as tabs and the versions in the chat's header, and the list of versions under it", async () => {
    app.script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take one</h1>", take: 1 } },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take two</h1>", take: 2 } },
      ],
    });
    await app$()
      .locator("h1")
      .click({ modifiers: ["Alt"] });
    await deck("[data-takes]").click();
    await deck("textarea").fill("Two headings");
    await deck("[data-send]").click();
    await idle();
    await h1("Take one");
    // Two takes: the header has their tabs, and no version yet.
    await expect.poll(() => deck("[data-deck-head] [data-take-tab]").count()).toBe(2);
    expect(await deck("[data-deck-head] [data-version]").count()).toBe(0);
    await deck("[data-deck-head] [data-take-tab='2']").click();
    await h1("Take two");
    await deck("[data-deck-head] [data-take-tab='1']").click();
    await h1("Take one");

    // A message in the ask's chat refines the take that shows: its version 2.
    app.script({
      steps: [{ tool: "src_edit", input: { path: FILE, old: "<h1>Take one</h1>", new: "<h1>Take one, again</h1>" } }],
    });
    await deck("textarea").fill("Again");
    await deck("[data-send]").click();
    await h1("Take one, again");
    await idle();
    await expect.poll(() => deck("[data-deck-head] [data-version]").textContent()).toBe("v2");
    // The version opens the list under the header: newest first, with the message that made each one.
    await deck("[data-deck-head] [data-version]").click();
    const items = deck("[role=listbox] [role=option]");
    await expect.poll(() => items.count()).toBe(2);
    expect(await items.nth(0).locator(".tvmade").textContent()).toBe("Again");
    expect(await items.nth(1).locator(".tvmade").textContent()).toBe("The first take");
    await items.nth(1).click();
    await h1("Take one");
    await expect.poll(() => deck("[data-deck-head] [data-version]").textContent()).toBe("v1");
    // The card in the frame shows no controls of its own: the chat's header has them.
    expect(await app$().locator(`${HOST} .tcard [data-original]`).count()).toBe(0);
    expect(await app$().locator(`${HOST} .flabel`).count()).toBe(1);
  });
});
