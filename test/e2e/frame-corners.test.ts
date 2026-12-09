// A frame's corners and its label on hover in a real Chrome, with the fake
// agent and the default settings: the four corner brackets sit on the
// outline's real corners and move while the run works, and the label shows
// only while the pointer is on the frame or the ask's chat is open.

import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp, watchPage } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

describe.skipIf(!chrome)("a frame's corners and its label on hover (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  /** The label's opacity: 0 while it is away. */
  const opacity = () => o(".flabel").evaluate((el) => getComputedStyle(el).opacity);
  /** Where the middle of each bracket's dash is, relative to the frame box, from the browser's own path maths. */
  const middles = () =>
    o(".box.frame .fcorners").evaluate((svg) =>
      [...svg.querySelectorAll("path")].map((p) => {
        const all = p.getTotalLength();
        const dash = Number(p.getAttribute("stroke-dasharray")!.split(" ")[0]);
        const off = Number(p.getAttribute("stroke-dashoffset"));
        const at = p.getPointAtLength((((dash / 2 - off) % all) + all) % all);
        return [Math.round(at.x * 10) / 10, Math.round(at.y * 10) / 10];
      }),
    );

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await watchPage(page);
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("draws four corners that move while the run works and rest on the real corners after it", async () => {
    app.script({
      steps: [
        { wait: 1500 },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Take one</h1>" } },
      ],
      reply: "Done.",
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await o("[data-quick] textarea").fill("A shorter heading");
    await o("[data-quick] [data-send]").click();
    await o(".box.frame.working").first().waitFor();
    /** True when every bracket's middle is on a corner of the frame box as it is now, inset by half the line. */
    const onCorners = async () => {
      const box = (await o(".box.frame").boundingBox())!;
      const corners = [
        [0.75, 0.75],
        [box.width - 0.75, 0.75],
        [box.width - 0.75, box.height - 0.75],
        [0.75, box.height - 0.75],
      ];
      const ms = await middles();
      return ms.every((m) => corners.some((c) => Math.abs(c[0]! - m[0]!) < 0.6 && Math.abs(c[1]! - m[1]!) < 0.6));
    };
    // Corner hops: the brackets leave the corners while the run works.
    await expect.poll(onCorners, { timeout: 5000, interval: 20 }).toBe(false);
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    // After the run, each bracket rests on a real corner of the outline, wide as it is.
    await expect.poll(onCorners).toBe(true);
    const sides = await o(".box.frame .fcorners path")
      .first()
      .evaluate((p) => getComputedStyle(p).strokeLinecap);
    expect(sides).toBe("square");
  });

  it("shows the label while the pointer is on the frame, or while the ask's chat is open", async () => {
    // The pointer is off the frame: the label is away and takes no clicks.
    await page.mouse.move(5, 5);
    await expect.poll(opacity).toBe("0");
    expect(await o(".flabel").evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    // On the frame: the label shows, and a click on it opens the ask's chat.
    const box = (await o(".box.frame").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(opacity).toBe("1");
    await o(".flabel").click();
    await o("[data-view='chat']").waitFor();
    // The chat is open: the label stays with the pointer away.
    await page.mouse.move(5, 5);
    await page.waitForTimeout(100);
    expect(await opacity()).toBe("1");
    await o("[data-close]").click();
    await expect.poll(opacity).toBe("0");
  });
});
