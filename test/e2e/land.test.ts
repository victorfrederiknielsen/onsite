// Takes as they land in a real Chrome, with the fake agent: a run
// of three takes pauses between its steps (FakeAgent gates). At each stage
// the test measures the frame's label and every control in the card's
// header with getBoundingClientRect. Until take 1 is ready, the card says
// what goes on: the title, the time and Stop, the step and the planned
// takes. From then on, the label and the place of each take control never
// change, and the step shows in the card while the run works. While take
// 2 is written, take 1 shows and is skipped; then ✓ keeps take 2 and
// stops the run.
//
// ONSITE_E2E_SHOTS=<folder> saves a screenshot of each stage and the
// measures there; ONSITE_E2E_SCHEME=dark takes them on a dark page.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FakeAgent, Script } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Locator, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, route, settled, startApp } from "./harness.ts";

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
  /** The card. */
  card: Rect;
  /** Every control of the card's header by its key: Original, the tabs, the space, Stop, the divider, ✕ and ✓; or the title, the time and Stop. */
  row: Record<string, Rect>;
  /** Each tab's state class, and whether it is pressed; then each planned take's state, such as "plan:writing". */
  tags: string[];
  /** The step line, while it shows. */
  status: string;
}

/** The label's box, the card's box and its header's boxes, rounded to a tenth of a pixel. */
const measure = (host: string): Layout => {
  const root = document.querySelector(host)!.shadowRoot!;
  const card = root.querySelector<HTMLElement>(".tcard")!;
  const r = (el: Element): Rect => {
    const b = el.getBoundingClientRect();
    return [b.x, b.y, b.width, b.height].map((n) => Math.round(n * 10) / 10) as Rect;
  };
  const step = card.querySelector<HTMLElement>(".tstep")!;
  return {
    label: r(root.querySelector(".flabel")!),
    card: r(card),
    row: Object.fromEntries(
      [...card.querySelectorAll(".tch > *, .ttabs > *")].map((el) => [el.getAttribute("data-key") ?? "", r(el)]),
    ),
    tags: [
      ...[...card.querySelectorAll<HTMLElement>("[data-take-tab]")].map(
        (t) =>
          `${["wait", "writing", "ready", "gone"].find((c) => t.classList.contains(c))}${t.getAttribute("aria-pressed") === "true" ? "*" : ""}`,
      ),
      ...[...card.querySelectorAll<HTMLElement>("[data-card-plans]:not([hidden]) [data-plan]")].map(
        (p) => `plan:${["wait", "writing", "ready", "gone"].find((c) => p.classList.contains(c))}`,
      ),
    ],
    status: step.hidden ? "" : (step.textContent ?? ""),
  };
};

describe.skipIf(!chrome)("takes as they land (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const seen: Record<string, Layout> = {};

  const o = (sel: string): Locator => page.locator(`${HOST} ${sel}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  const layout = () => page.evaluate(measure, HOST);
  const tag = (no: number) => o(`.tcard [data-take-tab="${no}"]`);
  const heading = (t: string) => page.waitForFunction((x) => document.querySelector("h1")?.textContent === x, t);

  /** Waits for the card to show these tab states, measures it, and takes a screenshot when asked. */
  async function stage(name: string, tags: string[], target: string) {
    await expect.poll(async () => (await layout()).tags, { timeout: 10_000 }).toEqual(tags);
    // The step and the tabs change in one draw. The card's fade-in moves it by a few pixels for
    // 140 ms: measure after the animations that end, not the spinners.
    await page.evaluate(async (host) => {
      const root = document.querySelector(host)!.shadowRoot!;
      const ending = [root.querySelector(".tcard")!, root.querySelector(".flabel")!]
        .flatMap((el) => el.getAnimations({ subtree: true }))
        .filter((a) => a.effect?.getTiming().iterations !== Infinity);
      await Promise.all(ending.map((a) => a.finished.catch(() => {})));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, HOST);
    const l = await layout();
    seen[`${target} ${name}`] = l;
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      const el = (await page.locator(target).first().boundingBox())!;
      const [x, y, w, h] = l.card;
      const left = Math.max(0, Math.min(x, el.x) - 24);
      const top = Math.max(0, Math.min(y, el.y) - 24);
      const clip = {
        x: left,
        y: top,
        width: Math.max(x + w, el.x + el.width) + 24 - left,
        height: Math.max(y + h, el.y + el.height) + 24 - top,
      };
      await page.screenshot({ path: join(SHOTS, `${SCHEME}-${target.replace(/\W+/g, "")}-${name}.png`), clip });
    }
    return l;
  }

  /**
   * The label, the card's place and width, and every control of its header stay. A control that only
   * one of the two has, such as Stop after the run ends, does not count: the others keep their place.
   */
  function same(a: Layout, b: Layout) {
    // The label keeps its corner; it loses its spinner when the run ends.
    expect(b.label.slice(0, 2)).toEqual(a.label.slice(0, 2));
    // The card keeps its width and its top. It moves along with the element's right edge when the element's
    // width changes, as a take changes its text: each control keeps its place in the header.
    expect(b.card[1]).toBe(a.card[1]);
    expect(b.card[2]).toBe(a.card[2]);
    // The space between the tabs and the right side grows when Stop goes.
    const both = Object.keys(a.row).filter((k) => k in b.row && k !== "grow");
    expect(both.length).toBeGreaterThan(0);
    const inCard = (l: Layout) =>
      both.map((k) => {
        const [x, y, w, h] = l.row[k]!;
        return [k, Math.round((x - l.card[0]) * 10) / 10, y, w, h];
      });
    expect(inCard(b)).toEqual(inCard(a));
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

  /** Opens the page, asks for three takes on the target from the quick chat, and returns at the first gate. */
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
    // The new ask is selected: its card shows from the ask on.
    await o(".tcard").waitFor();
  }

  it("keeps the label and every control of the card's header in place at each stage, shows and skips take 1 while take 2 is written, and stops the run with ✓", async () => {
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
    const working = ["plan:writing", "plan:wait", "plan:wait"];
    const first = await stage("1-read", working, "h1");
    // No take is ready: the card says what goes on. The header holds the ask's title, the run's time and Stop;
    // the body holds the message, the step and the planned takes.
    expect(Object.keys(first.row)).toEqual(["title", "time", "stop"]);
    expect(first.status).toBe("Reading Customers.tsx");
    expect(await o(".tcard [data-card-message]").textContent()).toBe("Three headings");
    expect(await o(".tcard [data-plan='2']").textContent()).toContain("Friendly");
    expect(await o(".flabel").getAttribute("data-state")).toBe("working");
    expect(await o(".tcard [data-original]").count()).toBe(0);
    expect(await o(".tcard [data-card-keep]").count()).toBe(0);

    app.agent.open(g("read"));
    await atGate(app.agent, g("write-1"));
    // Take 1 shows from its first write; it is not ready yet, so the card still says what goes on.
    await heading("Add customer");
    same(first, await stage("2-write-1", working, "h1"));
    expect(await o(".tcard [data-card-keep]").count()).toBe(0);

    app.agent.open(g("write-1"));
    await atGate(app.agent, g("ready-1"));
    // Take 1 is ready: the header holds Original, three tabs, the space, Stop, a divider, ✕ and ✓, and the
    // take's note shows under it. From here on, the header stays where it is.
    const ready1 = await stage("3-ready-1", ["ready*", "writing", "wait"], "h1");
    expect(Object.keys(ready1.row)).toEqual([
      "orig",
      "tabs",
      "tab-1",
      "tab-2",
      "tab-3",
      "grow",
      "stop",
      "sep",
      "skip",
      "keep",
    ]);
    expect(ready1.label.slice(0, 2)).toEqual(first.label.slice(0, 2));
    expect(await tag(1).getAttribute("aria-label")).toBe("Take 1 · Short");
    expect(await o(".tcard .ttitle h3").textContent()).toBe("Heading 1");
    expect(await o("[data-card-keep]").getAttribute("title")).toBe("Keep take 1 and stop the rest");

    app.agent.open(g("ready-1"));
    await atGate(app.agent, g("write-2"));
    // Take 2 is written. The page stays on take 1. Look at the original, then take 1 again, then skip take 1.
    same(ready1, await stage("4-write-2", ["ready*", "writing", "wait"], "h1"));
    await o(".tcard [data-original]").click();
    await heading("New customer");
    same(ready1, await stage("5-original", ["ready", "writing", "wait"], "h1"));
    await tag(1).click();
    await heading("Add customer");
    await o("[data-card-skip]").click();
    // The run goes on; take 1 keeps its place, struck through; no other take is ready, so the original shows.
    await heading("New customer");
    const skipped = await stage("6-skipped-1", ["gone", "writing", "wait"], "h1");
    same(ready1, skipped);
    expect((await state()).running.length).not.toBe(0);
    // Original stays pressed: the page shows the code on disk.
    expect(await o(".tcard [data-original]").getAttribute("aria-pressed")).toBe("true");

    app.agent.open(g("write-2"));
    await atGate(app.agent, g("ready-2"));
    same(ready1, await stage("7-ready-2", ["gone", "ready", "writing"], "h1"));
    await tag(2).click();
    await heading("Add a customer");
    same(ready1, await stage("8-show-2", ["gone", "ready*", "writing"], "h1"));

    // ✓ keeps take 2 and stops the run before take 3.
    await o("[data-card-keep]").click();
    await expect
      .poll(async () => (await state()).takes.map((t) => t.state), { timeout: 10_000 })
      .toEqual(["skipped", "kept"]);
    const s = await state();
    expect(s.running.length).toBe(0);
    expect(s.entries.findLast((e) => e.who === "agent" && e.kind === "takes")?.stopped).toBe(true);
    expect(readFileSync(join(app.root, FILE), "utf8")).toContain("<h1>Add a customer</h1>");
    await heading("Add a customer");
    await expect.poll(() => o(".tcard").count()).toBe(0);
    await expect.poll(() => o(".flabel").count()).toBe(0);
    await page.close();
  });

  it("keeps the label and the card's header in place under a short window, with the chat open", async () => {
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
    // The dock opens the chat on the selected ask; the card stays where it is.
    await o("[data-dock]").click();
    await o("[data-panel]").waitFor();
    const working = ["plan:writing", "plan:wait", "plan:wait"];
    const first = await stage("1-read", working, "p.lead");
    expect(first.status).toBe("Reading Customers.tsx");
    app.agent.open(g("read"));
    await atGate(app.agent, g("write-1"));
    same(first, await stage("2-write-1", working, "p.lead"));
    app.agent.open(g("write-1"));
    await atGate(app.agent, g("ready-1"));
    const ready1 = await stage("3-ready-1", ["ready*", "writing", "wait"], "p.lead");
    expect(ready1.label.slice(0, 2)).toEqual(first.label.slice(0, 2));
    for (const x of ["ready-1", "write-2", "ready-2"]) app.agent.open(g(x));
    await expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
    const done = await stage("4-done", ["ready*", "ready", "ready"], "p.lead");
    same(ready1, done);
    // The run ended: the step and Stop go, and the label is the filled pill.
    expect(done.status).toBe("");
    expect("stop" in done.row).toBe(false);
    expect(await o(".flabel").getAttribute("data-state")).toBe("ready");
    await page.close();
  });
});
