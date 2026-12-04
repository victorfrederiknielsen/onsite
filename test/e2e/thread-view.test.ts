// The thread shows what the person works on, and the panel's views fit
// their buttons, in a real Chrome. The empty state sits in the
// middle of the body. A reader keeps their line when a run's steps fold. A
// thread at its bottom stays there while the draft grows. A new ask glides
// into view. A selection in the streaming reply holds. In Changes, an
// opened diff does not move the row, and another diff opens at its top.
// Export's buttons stay in view, and Escape right after Export cancels it.
// The fake agent works offline: nothing leaves this machine.

import type { ScriptStep } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";

describe.skipIf(!chrome)("the thread in view (real Chrome, fake agent)", () => {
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
  const ask = async (text: string, steps: ScriptStep[]) => {
    app.script({ steps });
    await o("[data-panel] textarea").fill(text);
    await o("[data-send]").click();
    await idle();
    await sleep(300);
  };
  /** The thread's scroll: its top, and its distance from the bottom. */
  const scroll = () =>
    page.evaluate((h) => {
      const b = document.querySelector(h)!.shadowRoot!.querySelector(".panel .body") as HTMLElement;
      return { top: b.scrollTop, gap: b.scrollHeight - b.scrollTop - b.clientHeight };
    }, HOST);
  const scrollTo = (to: number | "bottom") =>
    page.evaluate(
      ([h, to]) => {
        const b = document.querySelector(h as string)!.shadowRoot!.querySelector(".panel .body") as HTMLElement;
        b.scrollTop = to === "bottom" ? b.scrollHeight : (to as number);
      },
      [HOST, to] as const,
    );
  /** The top of the first line in the thread that holds `needle`, in the viewport. */
  const lineTop = (needle: string) =>
    page.evaluate(
      ([h, n]) => {
        const body = document.querySelector(h as string)!.shadowRoot!.querySelector(".panel .body")!;
        const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
          const i = t.data.indexOf(n as string);
          if (i < 0) continue;
          const r = document.createRange();
          r.setStart(t, i);
          r.setEnd(t, i + (n as string).length);
          return r.getBoundingClientRect().top;
        }
        return null;
      },
      [HOST, needle] as const,
    );
  const box = async (sel: string) => (await o(sel).first().boundingBox())!;

  beforeAll(async () => {
    app = await startApp();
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

  it("shows the empty state in the middle of the body", async () => {
    await sleep(300);
    const body = await box(".panel .body");
    const empty = await box(".panel .empty");
    expect(Math.abs(empty.y + empty.height / 2 - (body.y + body.height / 2))).toBeLessThan(4);
  });

  it("keeps a thread at its bottom while the draft grows and shrinks", async () => {
    // The first ask makes a take, so the later messages go on in its chat. An ask with no take would end there.
    for (const a of [0, 1])
      await ask(`Tell me about the form, part ${a}`, [
        ...(a === 0
          ? [
              {
                tool: "src_edit",
                input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" },
              } as ScriptStep,
            ]
          : []),
        { text: `About the form, part ${a}. ${"It has four fields and two buttons. ".repeat(12)}` },
      ]);
    await scrollTo("bottom");
    await sleep(200);
    const end = async () => {
      const last = await box(".panel .turn:last-child .status");
      const body = await box(".panel .body");
      return body.y + body.height - (last.y + last.height);
    };
    expect((await scroll()).gap).toBeLessThanOrEqual(1);
    // A pasted draft of five lines, then one more line typed.
    await o("[data-panel] textarea").fill(Array.from({ length: 5 }, (_, i) => `Line ${i} of a draft`).join("\n"));
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("Line 5 of a draft");
    await sleep(200);
    // Before the fix, the composer grew 88 px over the end of the newest turn.
    expect((await scroll()).gap).toBeLessThanOrEqual(1);
    expect(await end()).toBeGreaterThanOrEqual(0);
    await o("[data-panel] textarea").fill("");
    await sleep(200);
    expect((await scroll()).gap).toBeLessThanOrEqual(1);
  });

  it("keeps the line that a reader reads in place when the run's steps fold", async () => {
    const steps: ScriptStep[] = [];
    for (let i = 0; i < 16; i++) {
      steps.push({ tool: "src_read", input: { path: FILE } });
      steps.push({ text: `Sentence ${i}: I look at the form and the heading to see what to change next. ` });
    }
    steps.push({ gate: "fold" });
    app.script({ steps });
    await o("[data-panel] textarea").fill("Read everything and tell me");
    await o("[data-send]").click();
    await gate("fold");
    await sleep(400);
    // The reader scrolls up, so the line sits at 40% of the body, with the steps above it.
    const body = await box(".panel .body");
    const want = body.y + body.height * 0.4;
    const at = (await lineTop("Sentence 3:"))!;
    await page.evaluate(
      ([h, d]) => {
        const b = document.querySelector(h as string)!.shadowRoot!.querySelector(".panel .body") as HTMLElement;
        b.scrollTop += d as number;
      },
      [HOST, at - want] as const,
    );
    await sleep(200);
    const read = (await lineTop("Sentence 3:"))!;
    expect(Math.abs(read - want)).toBeLessThan(2);
    expect((await scroll()).gap).toBeGreaterThan(24);
    app.agent.open("fold");
    await idle();
    await sleep(300);
    expect(await o(".panel .step").count()).toBe(0);
    // Before the fix, the line moved 154 px up.
    expect(Math.abs((await lineTop("Sentence 3:"))! - read)).toBeLessThan(2);
  });

  it("glides to a new ask that the person sends while they read further up", async () => {
    await scrollTo(0);
    await sleep(200);
    app.script({ steps: [{ text: "On it. " }, { gate: "sent" }, { text: "Done." }] });
    await o("[data-panel] textarea").fill("A new ask, sent while I read the top of the thread");
    await o("[data-send]").click();
    await gate("sent");
    await sleep(500);
    const body = await box(".panel .body");
    const asked = await box(".panel .turn:last-child .ask");
    const { gap } = await scroll();
    app.agent.open("sent");
    await idle();
    // Before the fix, the new ask stayed out of view, about 700 px below the body.
    expect(asked.y).toBeGreaterThanOrEqual(body.y);
    expect(asked.y + asked.height).toBeLessThanOrEqual(body.y + body.height);
    // At the bottom now: the run's text follows.
    expect(gap).toBeLessThanOrEqual(1);
  });

  it("keeps a word that the person selected in the streaming reply when more text comes", async () => {
    app.script({
      steps: [
        { text: "I read the form first. Then I look at the heading and the button. " },
        { gate: "word" },
        { text: "Now the labels. " },
        { gate: "more" },
        { text: "Done." },
      ],
    });
    await o("[data-panel] textarea").fill("Tell me what you read");
    await o("[data-send]").click();
    await gate("word");
    await sleep(300);
    const word = await page.evaluate((h) => {
      // The live reply has paragraphs: the text is in its first one.
      const t = document.querySelector(h)!.shadowRoot!.querySelector(".panel [data-live] p")!.firstChild as Text;
      const i = t.data.indexOf("heading");
      const r = document.createRange();
      r.setStart(t, i);
      r.setEnd(t, i + "heading".length);
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }, HOST);
    const selected = () =>
      page.evaluate((h) => {
        const root = document.querySelector(h)!.shadowRoot! as unknown as { getSelection?: () => Selection | null };
        return String(root.getSelection ? root.getSelection() : document.getSelection());
      }, HOST);
    await page.mouse.dblclick(word.x, word.y);
    await sleep(100);
    const first = await selected();
    app.agent.open("word");
    await gate("more");
    await sleep(200);
    const live = await o(".panel [data-live]").textContent();
    const after = await selected();
    app.agent.open("more");
    await idle();
    await sleep(200);
    const ended = await selected();
    expect(first).toBe("heading");
    expect(live).toContain("Now the labels.");
    // Before the fix, each new piece of text dropped the selection.
    expect(after).toBe("heading");
    // Before the fix, the end of the run dropped it: the live reply became a new element.
    expect(await o(".panel [data-live]").count()).toBe(0);
    expect(ended).toBe("heading");
  });

  it("keeps the clicked row in place when a diff opens in Changes, and opens another diff at its top", async () => {
    const notes = (name: string) => Array.from({ length: 40 }, (_, k) => `      {/* ${name} note ${k} */}`).join("\n");
    // The earlier tests' take goes, so Changes holds only this test's takes. Then a new ask, from the list.
    for (const t of (await state()).takes.filter((x) => x.state === "open"))
      await route(page, "POST", "skip", { take: t.id });
    if (await o("[data-back-list]").count()) await o("[data-back-list]").click();
    await ask("Rename the heading", [
      {
        tool: "src_edit",
        input: { path: FILE, old: "<h1>New customer</h1>", new: `<h1>Add a customer</h1>\n${notes("heading")}` },
      },
    ]);
    await ask("Shorten the lead", [
      {
        tool: "src_edit",
        input: {
          path: FILE,
          old: "You can change these details later.</p>",
          new: `Edit them later.</p>\n${notes("lead")}`,
        },
      },
    ]);
    await o("[data-panel] [data-menu-button]").click();
    await o("[data-menu]")
      .getByRole("menuitem", { name: /Changes/ })
      .click();
    await o(".panel .view .card button.row").first().waitFor();
    await sleep(300);
    const row = o(".panel .view .card button.row").first();
    await row.click();
    await sleep(300);
    const takes = o(".panel .view .card .actions .btn[aria-pressed]");
    expect(await takes.count()).toBe(2);
    const before = (await row.boundingBox())!.y;
    await takes.first().click();
    await o(".panel .diff").waitFor();
    await sleep(300);
    const moved = (await row.boundingBox())!.y - before;
    const first = await o(".panel .diff").evaluate((p) => {
      p.scrollTop = 120;
      return { top: p.scrollTop, text: p.textContent ?? "" };
    });
    await takes.nth(1).click();
    await sleep(300);
    const other = await o(".panel .diff").evaluate((p) => ({ top: p.scrollTop, text: p.textContent ?? "" }));
    await o("[data-back]").click();
    await sleep(200);
    // Before the fix, the view jumped to its bottom: the row moved 108 px up.
    expect(Math.abs(moved)).toBeLessThan(1);
    // Before the fix, the other diff kept the scroll of the first one.
    expect(first.top).toBe(120);
    expect(other.text).not.toBe(first.text);
    expect(other.top).toBe(0);
  });

  it("keeps Export's buttons in view, and Escape right after Export cancels it", async () => {
    await o("[data-panel] [data-menu-button]").click();
    await o("[data-menu]")
      .getByRole("menuitem", { name: /Export/ })
      .click();
    await o(".panel .vhead").waitFor();
    await sleep(400);
    const body = await box(".panel .body");
    const copy = await box(".panel .view [data-key=copy]");
    await page.keyboard.press("Escape");
    await sleep(300);
    expect(await o(".panel .vhead").count()).toBe(0);
    // Before the fix, Copy prompt sat 52 px below the body's bottom.
    expect(copy.y).toBeGreaterThanOrEqual(body.y);
    expect(copy.y + copy.height).toBeLessThanOrEqual(body.y + body.height);
    // The prompt loads a little slower: Escape comes in while Export waits for it.
    await page.route("**/__onsite/export", async (r) => {
      await sleep(200);
      await r.continue().catch(() => undefined);
    });
    const views: number[] = [];
    for (let i = 0; i < 2; i++) {
      await o("[data-panel] [data-menu-button]").click();
      await o("[data-menu]")
        .getByRole("menuitem", { name: /Export/ })
        .click();
      await page.keyboard.press("Escape");
      await sleep(700);
      views.push(await o(".panel .vhead").count());
      if (views.at(-1)) await o("[data-back]").click();
    }
    await page.unroute("**/__onsite/export");
    // Before the fix, Export opened after the Escape.
    expect(views).toEqual([0, 0]);
    expect(await o("[data-panel]").count()).toBe(1);
    expect(errors).toEqual([]);
  });
});
