// After Send, one more key press never stops the run, in a real Chrome
//. Before, a render kept the focused Send button and made it Stop,
// so one more Enter or Space stopped the run. Now Send, Queue and Stop are
// three nodes: the focus goes from Send to Queue, and a queued ask that
// starts keeps it there. The fake agent waits at a gate, so the run still
// works when the key goes down. Nothing leaves this machine.

import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

describe.skipIf(!chrome)("the focus after Send (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const errors: string[] = [];

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const state = () => route<ThreadState>(page, "GET", "state");
  const gate = async (name: string) => {
    for (let i = 0; i < 300 && !app.agent.waitsAt(name); i++) await sleep(50);
    expect(app.agent.waitsAt(name)).toBe(true);
  };
  const idle = async () => {
    for (let i = 0; i < 300 && (await state()).running.length; i++) await sleep(50);
    expect((await state()).running.length).toBeFalsy();
  };
  /** The aria-label of the overlay's focused element, or "" with none. */
  const focused = () =>
    page.evaluate((h) => document.querySelector(h)!.shadowRoot!.activeElement?.getAttribute("aria-label") ?? "", HOST);
  const stopped = async () => (await state()).entries.some((e) => e.who === "agent" && e.stopped);

  beforeAll(async () => {
    // One run at a time: these tests send a second ask while the first works, and it waits.
    app = await startApp({ runsAtOnce: 1 });
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("puts the focus on Queue after Enter on Send, and Enter and Space again leave the run going", async () => {
    app.script({ steps: [{ text: "Working. " }, { gate: "enter" }, { text: "Done." }] });
    await o("[data-panel] textarea").fill("Make the heading clearer");
    // The keyboard path: Tab from the text to Send, then Enter.
    await o("[data-panel] textarea").focus();
    for (let i = 0; i < 4 && (await focused()) !== "Send"; i++) await page.keyboard.press("Tab");
    expect(await focused()).toBe("Send");
    await page.keyboard.press("Enter");
    await gate("enter");
    await sleep(300);
    expect(await focused()).toBe("Queue");
    await page.keyboard.press("Enter");
    await page.keyboard.press(" ");
    await sleep(500);
    expect((await state()).running.length).toBeTruthy();
    expect(await stopped()).toBe(false);
    app.agent.open("enter");
    await idle();
    expect(await stopped()).toBe(false);
  });

  it("puts the focus on Queue after a click on Send, and keeps it there when a queued ask starts", async () => {
    app.script({ steps: [{ text: "One. " }, { gate: "first" }, { text: "Done." }] });
    await o("[data-panel] textarea").fill("Make the label shorter");
    await o("[data-panel] [data-send]").click();
    await gate("first");
    await sleep(300);
    expect(await focused()).toBe("Queue");
    await page.keyboard.press(" ");
    await sleep(300);
    expect((await state()).running.length).toBeTruthy();
    // A second ask waits; the first run ends and the queued ask starts.
    app.script({ steps: [{ text: "Two. " }, { gate: "second" }, { text: "Done." }] });
    await o("[data-panel] textarea").fill("A calmer card");
    await o("[data-panel] [data-send]").focus();
    await page.keyboard.press("Enter");
    for (let i = 0; i < 40 && !(await state()).queue?.length; i++) await sleep(50);
    app.agent.open("first");
    await gate("second");
    await sleep(400);
    expect(await focused()).toBe("Queue");
    await page.keyboard.press("Enter");
    await sleep(500);
    expect((await state()).running.length).toBeTruthy();
    expect(await stopped()).toBe(false);
    app.agent.open("second");
    await idle();
    expect(await stopped()).toBe(false);
    expect(errors).toEqual([]);
  });
});
