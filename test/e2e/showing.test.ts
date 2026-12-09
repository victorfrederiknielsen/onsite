// Two asks on different elements show a take each, at the same time, in a
// real Chrome. The second ask waits in the queue while the first
// works, so each starts from the disk. Each frame's bar toggles Original
// for its own ask. A third ask on the first ask's element builds on the
// first ask's take. The fake agent writes the takes; nothing leaves
// this machine.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, clickLabel, HOST, launch, route, startApp, watchPage } from "./harness.ts";

const PAGE = "src/pages/Customers.tsx";
const FORM = "src/components/CustomerForm.tsx";

describe.skipIf(!chrome)("two asks that show a take each (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  const text = (sel: string, t: string) =>
    page.waitForFunction(([s, x]) => document.querySelector(s!)?.textContent?.trim() === x, [sel, t] as const, {
      timeout: 15_000,
    });
  const h1 = (t: string) => text("h1", t);
  const save = (t: string) => text("button[type=submit]", t);

  beforeAll(async () => {
    // One run at a time: these tests send a second ask while the first works, and it waits.
    app = await startApp({ runsAtOnce: 1 });
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    page.on("console", (m) => {
      // The example app has no favicon: the browser's own request for it is not the app's error.
      if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico"))
        errors.push(`${m.text()} ${m.location().url}`);
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await watchPage(page);
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("shows both asks' takes at once, and toggles Original for one ask only", async () => {
    // The first ask, on the heading. It works long enough for the second ask to wait.
    app.script({
      steps: [
        { tool: "src_edit", input: { path: PAGE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
        { wait: 3000 },
      ],
      reply: "Done.",
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick] textarea").fill("Make the heading clearer");
    await o("[data-quick] [data-send]").click();
    // The fake agent reads its script when the run starts: the first edit proves it read this one.
    await h1("Add a customer");

    // The second ask, on the form's button in another file, waits its turn.
    app.script({
      steps: [{ tool: "src_edit", input: { path: FORM, old: ">Save customer<", new: ">Create customer<" } }],
      reply: "Done.",
    });
    await page.click("button[type=submit]", { modifiers: ["Alt"] });
    await o("[data-quick] textarea").fill("Say what the button makes");
    await expect.poll(() => o("[data-quick] [data-send]").getAttribute("aria-label")).toBe("Queue");
    await o("[data-quick] [data-send]").click();

    // Both runs end, and the page shows both changes.
    await save("Create customer");
    await expect
      .poll(async () => {
        const s = await state();
        return s.running.length === 0 && !s.queue ? s.showing.length : -1;
      })
      .toBe(2);
    expect(await page.textContent("h1")).toBe("Add a customer");
    const [first, second] = (await state()).showing;
    expect(first?.endsWith("-1") && second?.endsWith("-1")).toBe(true);

    // The newest ask's label opens its chat: Original in its take bar brings back its button, and the
    // heading of the first ask stays.
    const card = o("[data-takebar]");
    const secondAsk = (await state()).asks[1]!.id;
    await clickLabel(o(`[data-flabel="${secondAsk}"]`));
    await expect.poll(() => card.getAttribute("data-takebar")).toBe(secondAsk);
    await card.getByRole("button", { name: "Original", exact: true }).click();
    await save("Save customer");
    await expect.poll(async () => (await state()).showing).toEqual([first]);
    expect(await page.textContent("h1")).toBe("Add a customer");

    // The first ask's label opens its chat: toggle its Original.
    const firstAsk = (await state()).asks[0]!.id;
    await clickLabel(o(`[data-flabel="${firstAsk}"]`));
    await expect.poll(() => card.getAttribute("data-takebar")).toBe(firstAsk);
    await card.getByRole("button", { name: "Original", exact: true }).click();
    await h1("New customer");
    await expect.poll(async () => (await state()).showing).toEqual([]);
    // And back: the first ask's take, with the second ask still on its original.
    await card.getByRole("button", { name: "Original", exact: true }).click();
    await h1("Add a customer");
    expect((await page.textContent("button[type=submit]"))?.trim()).toBe("Save customer");

    // Both takes again, then the menu's "Show the original everywhere" hides both in one press.
    await route(page, "POST", "show", { take: second });
    await save("Create customer");
    // The overlay keeps the shown takes of its last state in the tab's storage: wait for that state.
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("onsite:shown"))).toBe(`${first} ${second}`);
    await o("[data-dock]").click({ button: "right" });
    const everywhere = o('[data-mkey="item:original"]');
    await expect.poll(() => everywhere.textContent()).toContain("Show the original everywhere");
    await everywhere.click();
    await h1("New customer");
    await save("Save customer");
    expect((await state()).showing).toEqual([]);
    // The same item now brings back each ask's take.
    await expect.poll(() => everywhere.textContent()).toContain("Show the takes again");
    await everywhere.click();
    await h1("Add a customer");
    await save("Create customer");
    expect((await state()).showing).toEqual([first, second]);
    await page.keyboard.press("Escape");

    // Nothing reached the disk, and the page logged no error.
    expect(readFileSync(join(app.root, PAGE), "utf8")).toContain("<h1>New customer</h1>");
    expect(readFileSync(join(app.root, FORM), "utf8")).toContain(">Save customer<");
    expect(errors).toEqual([]);
  });

  it("builds a new ask on the take of the selected element's ask, not on the take shown last", async () => {
    // The labels opened the chat: close it, so the next ask goes from the quick chat.
    if (await o("[data-panel]").count()) await o("[data-close]").click();
    await expect.poll(() => o("[data-panel]").count()).toBe(0);
    // Both asks show their take again; the second ask's take shows last.
    const [first, second] = (await state()).takes.map((t) => t.id);
    await route(page, "POST", "show", { take: second });
    await save("Create customer");
    expect(await state()).toMatchObject({ showing: [first, second], shown: second });

    // A third ask on the heading: its file is in the first ask's take only.
    app.script({
      steps: [
        { tool: "src_edit", input: { path: PAGE, old: "<h1>Add a customer</h1>", new: "<h1>Add a new customer</h1>" } },
      ],
      reply: "Done.",
    });
    const title = (await state()).asks[0]!.title;
    await page.click("h1", { modifiers: ["Alt"] });
    // Send's tooltip names the take the ask builds on, with its ask's title.
    await expect.poll(() => o("[data-quick] [data-send]").getAttribute("data-tip-more")).toBe(`On Take 1 · ${title}`);
    // The heading is in the first ask's frame: the quick chat offers to refine that ask instead.
    expect(await o("[data-quick-refine]").textContent()).toBe(`Refine ${title} instead`);
    await o("[data-quick] textarea").fill("Say it is new");
    await o("[data-quick] [data-send]").click();

    // The edit finds the first ask's heading, and the second ask's button stays.
    await h1("Add a new customer");
    expect((await page.textContent("button[type=submit]"))?.trim()).toBe("Create customer");
    await expect.poll(async () => (await state()).running).toEqual([]);
    const asked = readFileSync(join(app.root, ".onsite", "log.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { type: string; payload: { base?: string } })
      .filter((e) => e.type === "asked");
    expect(asked.map((e) => e.payload.base)).toEqual([undefined, undefined, first]);
    expect(readFileSync(join(app.root, PAGE), "utf8")).toContain("<h1>New customer</h1>");
    expect(errors).toEqual([]);
  });
});
