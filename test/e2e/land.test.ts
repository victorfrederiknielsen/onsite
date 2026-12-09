// Takes as they land in a real Chrome, with the fake agent: a run
// of three takes pauses between its steps (FakeAgent gates). At each stage
// the test measures the frame's label and every control in the chat's take
// bar with getBoundingClientRect. Until take 1 is ready, the chat shows the
// planned takes as take messages and the run's one step line, and the
// header shows the run's time. From then on, the label
// and the place of each take control never change. While take 2 is
// written, take 1 shows and is skipped; then ✓ keeps take 2 and stops the
// run.
//
// ONSITE_E2E_SHOTS=<folder> saves a screenshot of each stage and the
// measures there; ONSITE_E2E_SCHEME=dark takes them on a dark page.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FakeAgent, Script } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, clickLabel, HOST, launch, route, settled, startApp } from "./harness.ts";

const FILE = "src/pages/Customers.tsx";
const SHOTS = process.env.ONSITE_E2E_SHOTS ?? "";
const SCHEME = process.env.ONSITE_E2E_SCHEME === "dark" ? "dark" : "light";
const NOTES = [
  "A shorter heading, so the form says what it does in two plain words.",
  "A friendlier heading that speaks to the person, so the form feels less like paperwork.",
  "A heading with a short hint under it, so people know they can change the details later.",
];

/** A run of three takes on one line of Customers.tsx that waits at a gate after each step. The gates are named "<id>:<step>": an opened gate stays open. */
function script(id: string, old: string, news: string[]): Script {
  const edit = (n: number) => ({ tool: "src_edit" as const, input: { path: FILE, old, new: news[n - 1], take: n } });
  const note = (n: number) => ({
    tool: "take_note" as const,
    input: { take: n, title: `Heading ${n}`, why: NOTES[n - 1], points: ["A new heading", "Same form"] },
  });
  return {
    steps: [
      { text: "Take 1: Short\nTake 2: Friendly\nTake 3: With a hint\n\n" },
      { tool: "src_read", input: { path: FILE } },
      { gate: `${id}:read` },
      edit(1),
      { gate: `${id}:write-1` },
      note(1),
      { gate: `${id}:ready-1` },
      edit(2),
      { gate: `${id}:write-2` },
      note(2),
      { gate: `${id}:ready-2` },
      edit(3),
      note(3),
    ],
    reply: "Three headings.",
  };
}

/** Waits until the fake agent waits at a gate. It runs in this process, so this polls it. */
async function atGate(agent: FakeAgent, gate: string) {
  for (let t = 0; t < 10_000 && !agent.waitsAt(gate); t += 10) await new Promise((r) => setTimeout(r, 10));
  if (!agent.waitsAt(gate)) throw new Error(`the agent never reached ${gate}`);
}

type Rect = [number, number, number, number];
interface Layout {
  /** The frame's label. */
  label: Rect;
  /** The take bar under the chat's header, or null while no take is ready. */
  bar: Rect | null;
  /** Every control of the take bar by its key: Original, the tabs, the space, the divider, ✕ and ✓. */
  row: Record<string, Rect>;
  /** Each tab's state class, and whether it is pressed; then each take message's state, such as "msg:writing", with "*" when it shows. */
  tags: string[];
  /** The run's one line in the chat, which says what it does now, while it shows. */
  status: string;
}

const STATES = ["wait", "writing", "ready", "gone", "kept", "skipped", "aside"];

/** The label's box, the take bar's box and its controls' boxes, rounded to a tenth of a pixel. */
const measure = ([host, states]: [string, string[]]): Layout => {
  const root = document.querySelector(host)!.shadowRoot!;
  const bar = root.querySelector<HTMLElement>("[data-takebar]");
  const r = (el: Element): Rect => {
    const b = el.getBoundingClientRect();
    return [b.x, b.y, b.width, b.height].map((n) => Math.round(n * 10) / 10) as Rect;
  };
  const state = (el: Element) => states.find((c) => el.classList.contains(c));
  const step = root.querySelector<HTMLElement>("[data-panel] [data-now]");
  return {
    label: r(root.querySelector(".flabel")!),
    bar: bar ? r(bar) : null,
    row: Object.fromEntries(
      [...(bar?.querySelectorAll(":scope > *, .ttabs > *") ?? [])].map((el) => [
        el.getAttribute("data-key") ?? "",
        r(el),
      ]),
    ),
    tags: [
      ...[...(bar?.querySelectorAll<HTMLElement>("[data-take-tab]") ?? [])].map(
        (t) => `${state(t)}${t.getAttribute("aria-pressed") === "true" ? "*" : ""}`,
      ),
      ...[...root.querySelectorAll<HTMLElement>("[data-take-msg]")].map(
        (m) => `msg:${state(m)}${m.classList.contains("on") ? "*" : ""}`,
      ),
    ],
    status: step?.textContent ?? "",
  };
};

describe.skipIf(!chrome)("takes as they land (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const seen: Record<string, Layout> = {};

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  const layout = () => page.evaluate(measure, [HOST, STATES] as [string, string[]]);
  const tag = (no: number) => o(`[data-takebar] [data-take-tab="${no}"]`);
  const heading = (t: string) => page.waitForFunction((x) => document.querySelector("h1")?.textContent === x, t);

  /** Waits for the chat to show these states, measures it, and takes a screenshot when asked. */
  async function stage(name: string, tags: string[], target: string) {
    await expect.poll(async () => (await layout()).tags, { timeout: 10_000 }).toEqual(tags);
    // The step and the tabs change in one draw. Measure after the animations that end, not the spinners.
    await page.evaluate(async (host) => {
      const root = document.querySelector(host)!.shadowRoot!;
      const ending = [root.querySelector("[data-panel]")!, root.querySelector(".flabel")!]
        .flatMap((el) => el.getAnimations({ subtree: true }))
        .filter((a) => a.effect?.getTiming().iterations !== Infinity);
      await Promise.all(ending.map((a) => a.finished.catch(() => {})));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, HOST);
    const l = await layout();
    seen[`${target} ${name}`] = l;
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: join(SHOTS, `${SCHEME}-${target.replace(/\W+/g, "")}-${name}.png`) });
    }
    return l;
  }

  /**
   * The label keeps its corner, and the take bar its place and every control in it. A control that only
   * one of the two has, such as the version, does not count: the others keep their place.
   */
  function same(a: Layout, b: Layout) {
    // The label keeps its corner; it loses its spinner when the run ends.
    expect(b.label.slice(0, 2)).toEqual(a.label.slice(0, 2));
    if (!a.bar || !b.bar) return;
    expect(b.bar).toEqual(a.bar);
    const both = Object.keys(a.row).filter((k) => k in b.row && k !== "grow");
    expect(both.length).toBeGreaterThan(0);
    expect(both.map((k) => b.row[k])).toEqual(both.map((k) => a.row[k]));
  }

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
  });
  afterAll(async () => {
    if (SHOTS) writeFileSync(join(SHOTS, `${SCHEME}-measures.json`), JSON.stringify(seen, null, 2));
    await browser?.close();
    await app?.close();
  });

  /**
   * Opens the page, asks for three takes on the target from the quick chat, and returns at the first
   * gate. A click on the ask's label opens its chat.
   */
  async function ask(id: string, target: string, s: Script, viewport = { width: 1280, height: 860 }, scroll = 0) {
    page = await browser.newPage({ viewport, colorScheme: SCHEME });
    // The example app has no dark theme: for the dark screenshots, paint it dark. The overlay reads the page's background.
    if (SCHEME === "dark") {
      await page.addInitScript(() => {
        addEventListener("DOMContentLoaded", () => {
          const s = document.createElement("style");
          s.textContent =
            "html,body{background:#161616!important}body *{background-color:transparent!important;color:#e6e6e6!important;border-color:#3a3a3a!important}";
          document.head.append(s);
        });
      });
    }
    await page.goto(`${app.url}/#/customers/new`);
    await page.waitForSelector("input[name=company]");
    await o("[data-dock]").waitFor();
    if (scroll) await page.evaluate((y) => window.scrollTo(0, y), scroll);
    app.script(s);
    await page.click(target, { modifiers: ["Alt"] });
    await o("[data-quick]").waitFor();
    // Its entrance first: a click on a moving part may scroll the page (harness.ts, settled).
    await settled(o("[data-quick]"));
    for (const n of ["2", "3"]) {
      await o("[data-quick] [data-takes]").click();
      await expect.poll(() => o("[data-quick] [data-takes]").getAttribute("data-n")).toBe(n);
    }
    await o("[data-quick] textarea").fill("Three headings");
    await o("[data-quick] [data-send]").click();
    await atGate(app.agent, `${id}:read`);
    // No card on the page: the label opens the ask's chat.
    expect(await o(".tcard").count()).toBe(0);
    await clickLabel(o(".flabel").last());
    await o("[data-panel] [data-take-msg]").first().waitFor();
  }

  it("keeps the label and every control of the take bar in place at each stage, shows and skips take 1 while take 2 is written, and stops the run with ✓", async () => {
    const g = (step: string) => `above:${step}`;
    await ask(
      "above",
      "h1",
      script("above", "<h1>New customer</h1>", [
        "<h1>Add customer</h1>",
        "<h1>Add a customer</h1>",
        "<h1>New customer, with a hint</h1>",
      ]),
    );
    const working = ["msg:writing", "msg:wait", "msg:wait"];
    const first = await stage("1-read", working, "h1");
    // No take is ready: no take bar. The chat's header holds the ask's title and the run's time; the chat holds
    // the planned takes, with no spinner, and the run's one line with its step. The fake agent sends no live
    // step, so the line shows the newest logged step, once "Working…" had its while.
    expect(first.bar).toBeNull();
    await expect.poll(async () => (await layout()).status).toBe("Reading Customers.tsx");
    expect(await o("[data-panel] .spin").count()).toBe(1);
    expect(await o("[data-panel] [data-now] .spin").count()).toBe(1);
    expect(await o("[data-head-time]").textContent()).toMatch(/^\d+:\d\d$/);
    expect(await o("[data-take-msg='2']").textContent()).toContain("Friendly");
    expect(await o(".flabel").getAttribute("data-state")).toBe("working");
    expect(await o("[data-original]").count()).toBe(0);
    expect(await o("[data-keep]").count()).toBe(0);

    app.agent.open(g("read"));
    await atGate(app.agent, g("write-1"));
    // Take 1 shows from its first write; it is not ready yet, so there is still no take bar.
    await heading("Add customer");
    same(first, await stage("2-write-1", working, "h1"));
    expect(await o("[data-keep]").count()).toBe(0);

    app.agent.open(g("write-1"));
    await atGate(app.agent, g("ready-1"));
    // Take 1 is ready: the take bar holds Original, three tabs, the space, a divider, ✕ and ✓. Stop stays in
    // the composer. Take 1's message fills in where it was. From here on, the take bar stays where it is.
    const msgs = (a: string, b: string, c: string) => [`msg:${a}`, `msg:${b}`, `msg:${c}`];
    const ready1 = await stage("3-ready-1", ["ready*", "writing", "wait", ...msgs("ready*", "writing", "wait")], "h1");
    expect(Object.keys(ready1.row)).toEqual(["orig", "tabs", "tab-1", "tab-2", "tab-3", "grow", "sep", "skip", "keep"]);
    expect(ready1.label.slice(0, 2)).toEqual(first.label.slice(0, 2));
    expect(await tag(1).getAttribute("aria-label")).toBe("Take 1 · Short");
    expect(await o("[data-take-msg='1'] .tmtitle").textContent()).toBe("Heading 1");
    expect(await o("[data-keep]").getAttribute("title")).toBe("Keep take 1 and stop the rest");
    expect(await o("[data-panel] [data-stop]").count()).toBe(1);
    // The label names the take that shows.
    expect(await o(".flabel [data-flabel-take]").textContent()).toBe("1");

    app.agent.open(g("ready-1"));
    await atGate(app.agent, g("write-2"));
    // Take 2 is written. The page stays on take 1. Look at the original, then take 1 again, then skip take 1.
    same(ready1, await stage("4-write-2", ["ready*", "writing", "wait", ...msgs("ready*", "writing", "wait")], "h1"));
    await o("[data-takebar] [data-original]").click();
    await heading("New customer");
    same(ready1, await stage("5-original", ["ready", "writing", "wait", ...msgs("ready", "writing", "wait")], "h1"));
    await tag(1).click();
    await heading("Add customer");
    await o("[data-skip]").click();
    // The run goes on; take 1 keeps its place, struck through; no other take is ready, so the original shows.
    await heading("New customer");
    const skipped = await stage(
      "6-skipped-1",
      ["gone", "writing", "wait", ...msgs("skipped", "writing", "wait")],
      "h1",
    );
    same(ready1, skipped);
    expect((await state()).running.length).not.toBe(0);
    // Original stays pressed: the page shows the code on disk.
    expect(await o("[data-takebar] [data-original]").getAttribute("aria-pressed")).toBe("true");

    app.agent.open(g("write-2"));
    await atGate(app.agent, g("ready-2"));
    same(ready1, await stage("7-ready-2", ["gone", "ready", "writing", ...msgs("skipped", "ready", "writing")], "h1"));
    // Show in take 2's message shows it.
    await o("[data-take-msg='2'] [data-show-take]").click();
    await heading("Add a customer");
    same(ready1, await stage("8-show-2", ["gone", "ready*", "writing", ...msgs("skipped", "ready*", "writing")], "h1"));

    // ✓ keeps take 2 and stops the run before take 3.
    await o("[data-keep]").click();
    await expect
      .poll(async () => (await state()).takes.map((t) => t.state), { timeout: 10_000 })
      .toEqual(["skipped", "kept"]);
    const s = await state();
    expect(s.running.length).toBe(0);
    expect(s.entries.findLast((e) => e.who === "agent" && e.kind === "takes")?.stopped).toBe(true);
    expect(readFileSync(join(app.root, FILE), "utf8")).toContain("<h1>Add a customer</h1>");
    await heading("Add a customer");
    await expect.poll(() => o("[data-takebar]").count()).toBe(0);
    await expect.poll(() => o(".flabel").count()).toBe(0);
    await page.close();
  });

  it("keeps the label in place under a short window, with the chat open", async () => {
    // A short viewport, scrolled so the lead paragraph sits at the top: no room above it for the label.
    const g = (step: string) => `below:${step}`;
    await ask(
      "below",
      "p.lead",
      script("below", "You can change these details later.", [
        "Edit them later.",
        "Change them any time.",
        "You can edit them.",
      ]),
      { width: 1280, height: 520 },
      120,
    );
    const working = ["msg:writing", "msg:wait", "msg:wait"];
    const first = await stage("1-read", working, "p.lead");
    await expect.poll(async () => (await layout()).status).toBe("Reading Customers.tsx");
    app.agent.open(g("read"));
    await atGate(app.agent, g("write-1"));
    same(first, await stage("2-write-1", working, "p.lead"));
    app.agent.open(g("write-1"));
    await atGate(app.agent, g("ready-1"));
    const ready1 = await stage(
      "3-ready-1",
      ["ready*", "writing", "wait", "msg:ready*", "msg:writing", "msg:wait"],
      "p.lead",
    );
    expect(ready1.label.slice(0, 2)).toEqual(first.label.slice(0, 2));
    for (const x of ["ready-1", "write-2", "ready-2"]) app.agent.open(g(x));
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    const done = await stage("4-done", ["ready*", "ready", "ready", "msg:ready*", "msg:ready", "msg:ready"], "p.lead");
    same(ready1, done);
    // The run ended: the step, the time and Stop go, and the label is the filled tab.
    expect(done.status).toBe("");
    expect(await o("[data-head-time]").count()).toBe(0);
    expect(await o("[data-panel] [data-stop]").count()).toBe(0);
    expect(await o(".flabel").getAttribute("data-state")).toBe("ready");
    await page.close();
  });
});
