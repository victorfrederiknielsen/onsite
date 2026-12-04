// @vitest-environment happy-dom
// Takes as they land: the ask's chat from the ask to the end. The fake
// server holds its scripted run between takes, so each stage can be
// checked: the planned take messages, the take bar and its tabs' states,
// Original off then on, ✕ and ✓ off until the shown take is ready, ⌥O,
// Left and Right over the ready takes only, ✕ during the run, ✓ that stops
// the run, and the run's time in the chat's header.

import type { WsEventName, WsEvents } from "@onsite/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { httpClient } from "../src/client.ts";
import type { StudioLink } from "../src/link.ts";
import { Overlay } from "../src/overlay.ts";
import { FAKE_NOTES, FakeHot, FakeOnsite, fakeFetch, PAGE_STAMPS } from "./fake-server.ts";

const until = async (f: () => boolean, ms = 3000) => {
  for (let t = 0; t < ms && !f(); t += 5) await new Promise((r) => setTimeout(r, 5));
  if (!f()) throw new Error("timed out");
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAGE = `
  <main data-onsite-src="src/pages/Projects.tsx:12:5" data-onsite-comp="Projects">
    <h1 data-onsite-src="${PAGE_STAMPS.title}" data-onsite-comp="Projects">Projects</h1>
    <article class="card" data-onsite-src="${PAGE_STAMPS.card}" data-onsite-comp="ProjectCard">
      <div data-onsite-src="${PAGE_STAMPS.budget}" data-onsite-comp="ProjectCard">Budget €42,000</div>
    </article>
    <input id="search" data-onsite-src="src/pages/Projects.tsx:20:7" />
  </main>`;

let o: Overlay | null = null;
let fake: FakeOnsite;
let hot: FakeHot;

const $ = (sel: string) => o!.shadow.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...o!.shadow.querySelectorAll<HTMLElement>(sel)];
const bar = () => $("[data-takebar]");
/** The state class of each take's tab, by number. */
const states = () =>
  $$("[data-takebar] [data-take-tab]").map((b) =>
    ["wait", "writing", "ready", "gone"].find((c) => b.classList.contains(c)),
  );
const tag = (no: number) => $(`[data-takebar] [data-take-tab="${no}"]`)!;
const original = () => $("[data-takebar] [data-original]")!;
const skip = () => $("[data-takebar] [data-skip]")!;
const keep = () => $("[data-takebar] [data-keep]")!;
const off = (el: HTMLElement) => el.getAttribute("aria-disabled") === "true";
/** The take messages in the chat: the number, the title and the state, joined by spaces. */
const plans = () =>
  $$("[data-take-msg]").map((m) =>
    [m.querySelector(".tmno"), m.querySelector(".tmtitle"), m.querySelector(".tmstate, .tmshow, .tmbtn")]
      .map((c) => c?.textContent ?? "")
      .join(" "),
  );
const msg = (no: number) => $(`[data-take-msg="${no}"]`);
/** The classes of the controls in the take bar, in order. */
const heads = () => [...(bar()?.children ?? [])].map((el) => el.className);
const pressed = (el: HTMLElement) => el.getAttribute("aria-pressed") === "true";
/** The run's time in the chat's header. */
const time = () => $("[data-head-time]")?.textContent ?? "";
/** A key press, as the browser sends it: ⌥O is code KeyO, whatever character the layout types. */
const press = (el: EventTarget, init: KeyboardEventInit) => {
  const e = new KeyboardEvent("keydown", { bubbles: true, composed: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};
const optionO = (el: EventTarget) => press(el, { key: "ø", code: "KeyO", altKey: true });
/** Puts the focus in the take bar, so its keys work. */
const focusBar = () => original().focus();

/**
 * Mounts the overlay and sends an ask of three takes on the budget from the panel, with the run held at
 * the gates. The panel shows the new ask's chat. With `studio`, the overlay docks its panel in that chat
 * column, as in the side-by-side page.
 */
async function start(gates = ["after-read", "after-1", "after-2"], studio: StudioLink | null = null) {
  const h = new FakeHot();
  hot = h;
  fake = new FakeOnsite(
    <E extends WsEventName>(event: E, data: WsEvents[E]) => queueMicrotask(() => h.emit(event, data)),
    2,
  );
  for (const g of gates) fake.hold(g);
  o = new Overlay({ client: httpClient({ fetch: fakeFetch(fake) }), hot, updateWait: 20, studio });
  // The docked panel is always open.
  if (!studio) o.setOpen(true);
  o.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!);
  o.textarea.value = "Make the budget easier to read";
  o.textarea.dispatchEvent(new Event("input"));
  o.setCount(3);
  await o.send();
}

/** Lets the held run go on to the next gate, and waits until the overlay shows it. */
async function next(from: string, to: string) {
  fake.release(from);
  await until(() => fake.waitsAt(to));
  await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
}

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = PAGE;
});
afterEach(() => {
  o?.destroy();
  o = null;
  fake.close();
});

describe("takes as they land", () => {
  it("shows the planned takes in the chat until take 1 is ready, then the take bar, and only the states change", async () => {
    await start();
    await until(() => fake.waitsAt("after-read") && msg(3) !== null);
    await until(() => o!.thread.seq === fake.state.seq);
    // While the agent reads, no take is ready: no take bar, and no card on the page.
    expect(bar()).toBeNull();
    expect($(".tcard")).toBeNull();
    // The chat's header holds the ask's title and the run's time; Stop is in the composer.
    expect($("[data-head] h2")?.textContent).toBe("ProjectCard");
    expect(time()).toMatch(/^0:0\d$/);
    expect($("[data-head-time]")?.classList.contains("mono")).toBe(true);
    expect($("[data-panel] [data-stop]")?.getAttribute("aria-label")).toBe("Stop");
    // The planned takes from the reply's "Take N: …" lines: take 1 is written, the rest wait.
    expect(plans()).toEqual([
      "1 a budget bar Being written",
      "2 a ring with the amount left Waits its turn",
      "3 a bigger title Waits its turn",
    ]);
    // No spinner in a take message: the turn's one step line is the chat's only spinner.
    expect(msg(1)!.querySelector(".spin")).toBeNull();
    expect(msg(2)!.querySelector(".spin")).toBeNull();
    expect(msg(2)!.classList.contains("wait")).toBe(true);
    expect($$("[data-panel] .spin")).toHaveLength(1);
    // The line says "Working…" for its first while, then the logged read (steady.ts).
    await until(() => /ProjectCard\.tsx$/.test($("[data-now]")?.textContent ?? ""));
    // The label is the white working tab with a spinner and the ask's title.
    const label = $("[data-flabel]")!;
    expect(label.dataset.state).toBe("working");
    expect(label.querySelector(".spin")).not.toBeNull();
    expect(label.textContent).toBe("ProjectCard");
    const first = msg(1)!;

    // Take 1 is written and noted: it is ready. The take bar shows; take 2 gets the spinner.
    await next("after-read", "after-1");
    const el = bar()!;
    expect(el).not.toBeNull();
    expect(states()).toEqual(["ready", "writing", "wait"]);
    // No Stop in the take bar: it stays in the composer.
    expect(heads()).toEqual(["tib torig", "ttabs", "tgrow", "tsep", "fib skip", "fib keep"]);
    expect($("[data-panel] [data-stop]")).not.toBeNull();
    expect(time()).toMatch(/^0:0\d$/);
    // No spinner on a tab: take 2's tab is orange while it is written.
    expect(tag(2).querySelector(".spin")).toBeNull();
    expect(tag(2).classList.contains("writing")).toBe(true);
    // The last write went into take 1, so take 2's tooltip names no step yet.
    expect(tag(2).getAttribute("aria-label")).toBe("Take 2 · a ring with the amount left · being written");
    expect(tag(1).getAttribute("aria-label")).toBe("Take 1 · a budget bar");
    expect(tag(1).title).toBe(`Take 1 · a budget bar\n${FAKE_NOTES[0]}`);
    expect(tag(3).getAttribute("aria-label")).toBe("Take 3 · a bigger title · waits its turn");
    // Take 1 shows from its first write, and is pressed; Original works now; ✕ and ✓ act on take 1.
    expect(pressed(tag(1))).toBe(true);
    expect(off(original())).toBe(false);
    expect(off(skip()) || off(keep())).toBe(false);
    expect(keep().title).toBe("Keep take 1 and stop the rest");
    expect(skip().title).toBe("Skip take 1. The run goes on.");
    // Take 1's message filled in where it was: it shows, with its note.
    expect(msg(1)).toBe(first);
    // It shows: its orange edge and filled badge say so, with no tag; its aria-label says "showing".
    expect(plans()[0]).toBe("1 A budget bar ");
    expect(msg(1)!.classList.contains("on")).toBe(true);
    expect(msg(1)!.getAttribute("aria-label")).toBe("Take 1, showing: A budget bar");
    expect(plans()[1]).toBe("2 a ring with the amount left Being written");
    // The label names the take that shows.
    expect($("[data-flabel]")!.textContent).toBe("ProjectCard 1");

    // Take 2 is ready; the page stays on take 1.
    await next("after-1", "after-2");
    expect(states()).toEqual(["ready", "ready", "writing"]);
    expect(fake.state.shown).toMatch(/-1$/);
    expect(pressed(tag(1)) && !pressed(tag(2))).toBe(true);
    expect(plans()[1]).toMatch(/ Show$/);

    // The run ends: every tab is ready, the time and Stop go, and the same take bar stays.
    fake.release("after-2");
    await until(() => o!.thread.running.length === 0 && !o!.busy);
    expect(bar()).toBe(el);
    expect(states()).toEqual(["ready", "ready", "ready"]);
    expect(keep().title).toBe("Keep take 1: write it to your files");
    expect($("[data-head-time]")).toBeNull();
    expect($("[data-panel] [data-stop]")).toBeNull();
    expect($("[data-flabel]")!.dataset.state).toBe("ready");
    // The run's activity folds into one line.
    expect($(".sfold")?.textContent).toBe("Read 1 file, listed 1 folder, wrote 3 takes");
  });

  it("keeps ✕ and ✓ off while the shown take is written, and passes over takes that are not ready", async () => {
    await start(["after-1", "after-2"]);
    await until(() => fake.waitsAt("after-1"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy && bar() !== null);
    focusBar();
    // Right: take 2 is not ready, and take 3 neither. Nothing switches.
    press(bar()!, { key: "ArrowRight" });
    await sleep(20);
    expect(fake.state.shown).toMatch(/-1$/);
    // A tag that is not ready does nothing on a click.
    tag(2).click();
    await sleep(20);
    expect(fake.state.shown).toMatch(/-1$/);
    await next("after-1", "after-2");
    press(bar()!, { key: "ArrowRight" });
    await until(() => fake.state.shown.endsWith("-2") && !o!.busy);
    press(bar()!, { key: "ArrowRight" });
    await sleep(20);
    expect(fake.state.shown).toMatch(/-2$/);
    press(bar()!, { key: "ArrowLeft" });
    await until(() => fake.state.shown.endsWith("-1") && !o!.busy);
    fake.release("after-2");
  });

  it("toggles the original with ⌥O anywhere and in the composer, but not in the app's own text fields", async () => {
    await start(["after-read", "after-1"]);
    await until(() => fake.waitsAt("after-read") && msg(1) !== null);
    // No take is ready: no take bar, and ⌥O does nothing yet.
    expect(bar()).toBeNull();
    optionO(document.body);
    await sleep(20);
    expect(fake.state.shown).toBe("");
    await next("after-read", "after-1");

    // The person works on the page: the composer's text has no focus.
    o!.textarea.blur();
    let e = optionO(document.body);
    expect(e.defaultPrevented).toBe(true);
    await until(() => fake.state.shown === "" && !o!.busy);
    expect(pressed(original())).toBe(true);
    // While the original shows, ✕ and ✓ are off.
    expect(off(skip()) && off(keep())).toBe(true);
    expect(keep().title).toBe("Show a ready take to keep it");

    // In the app's own text field, ⌥O types as usual.
    const input = document.querySelector<HTMLInputElement>("#search")!;
    input.focus();
    e = optionO(input);
    expect(e.defaultPrevented).toBe(false);
    await sleep(20);
    expect(fake.state.shown).toBe("");
    input.blur();

    // In Onsite's composer, ⌥O toggles.
    await until(() => o!.textarea.isConnected);
    o!.textarea.focus();
    e = optionO(o!.textarea);
    expect(e.defaultPrevented).toBe(true);
    await until(() => fake.state.shown.endsWith("-1") && !o!.busy);
    expect(pressed(original())).toBe(false);
    // The plain O in the take bar works too.
    focusBar();
    press(bar()!, { key: "o" });
    await until(() => fake.state.shown === "" && !o!.busy);
    fake.release("after-1");
  });

  it("skips the shown take during the run: the run goes on and the page moves to the next ready take", async () => {
    await start(["after-2"]);
    await until(() => fake.waitsAt("after-2"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    tag(2).click();
    await until(() => fake.state.shown.endsWith("-2") && !o!.busy);
    expect(skip().getAttribute("aria-label")).toBe("Skip take 2");
    skip().click();
    await until(() => fake.state.takes[1]?.state === "skipped" && !o!.busy);
    // The run goes on; take 2 keeps its place, struck through; the page shows take 1.
    expect(o!.thread.running).not.toEqual([]);
    await until(() => states().join(" ") === "ready gone writing");
    expect(tag(2).getAttribute("aria-label")).toBe("Take 2 · skipped");
    // Its message stays in the chat and says so.
    expect(plans()[1]).toMatch(/ Skipped$/);
    await until(() => fake.state.shown.endsWith("-1"));
    fake.release("after-2");
    await until(() => o!.thread.running.length === 0 && !o!.busy);
    expect(states()).toEqual(["ready", "gone", "ready"]);
  });

  it("keeps the shown take with ✓ during the run, which stops the run", async () => {
    await start(["after-1"]);
    await until(() => fake.waitsAt("after-1"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    keep().click();
    await until(() => fake.state.takes[0]?.state === "kept");
    await until(() => o!.thread.running.length === 0 && !o!.busy);
    expect(fake.state.entries.find((e) => e.who === "agent" && e.stopped)).toBeDefined();
    // Every take of the ask is done with: the frame, its label and the take bar go.
    await until(() => bar() === null && $("[data-flabel]") === null);
    expect(o!.toast?.text).toContain("Kept Take 1");
  });

  it("has no card on the page: the take bar in the chat holds the controls", async () => {
    await start(["after-1"]);
    await until(() => fake.waitsAt("after-1"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    expect($("[data-panel] [data-takebar] [data-original]")).not.toBeNull();
    expect($(".page [data-original], .page [data-keep]")).toBeNull();
    fake.release("after-1");
  });
});

describe("what the run does now", () => {
  const label = () => $("[data-flabel]")!;
  const now = () => $("[data-now]")?.textContent ?? null;
  const step = () => now() ?? "";

  it("shows the file that the agent writes, with its size, wherever the step shows, until the write lands", async () => {
    await start(["writing-1"]);
    await until(() => fake.waitsAt("writing-1"));
    const line = "Editing take 1 · ProjectCard.tsx · 3.2 kB";
    await until(() => step() === line);
    // The planned take and the label say it too.
    expect(plans()[0]).toBe("1 a budget bar Being written");
    expect(label().getAttribute("aria-label")).toBe(`ProjectCard, working: ${line}. Open its chat.`);
    // The write lands, and no live step follows: the line keeps the live words until the run ends. It never
    // falls back to the logged write.
    fake.release("writing-1");
    const seen = new Set<string>();
    await until(() => {
      seen.add(step());
      return o!.thread.running.length === 0;
    });
    expect([...seen].filter((s) => s !== "" && s !== line)).toEqual([]);
    expect(now()).toBeNull();
  });

  it("says that the run waits for Claude when no data came for 30 s, with the time growing, and shows thinking", async () => {
    await start(["after-read"]);
    await until(() => fake.waitsAt("after-read"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    const run = o!.thread.running[0]!;
    const waiting = (s: string) => /^Waiting for Claude · 0:4\d$/.test(s);
    hot.emit("onsite:text", { run, text: "", dataAt: new Date(Date.now() - 45_000).toISOString() });
    await until(() => waiting(step()));
    const first = step();
    expect(label().getAttribute("aria-label")).toContain("ProjectCard, working: Waiting for Claude · 0:4");
    // The time counts up while nothing comes.
    await until(() => step() !== first, 2500);
    expect(waiting(step())).toBe(true);
    // Data comes: the model thinks.
    hot.emit("onsite:text", { run, text: "", step: { type: "thinking" }, dataAt: new Date().toISOString() });
    await until(() => step() === "Thinking…");
    // Under 30 s with no step: the last live words stay, not the logged step.
    hot.emit("onsite:text", { run, text: "", dataAt: new Date(Date.now() - 20_000).toISOString() });
    await sleep(700);
    expect(step()).toBe("Thinking…");
    // Quiet again, then data with no step: the time goes, and the last live words come back.
    hot.emit("onsite:text", { run, text: "", dataAt: new Date(Date.now() - 45_000).toISOString() });
    await until(() => waiting(step()), 2000);
    hot.emit("onsite:text", { run, text: "", dataAt: new Date().toISOString() });
    await until(() => step() === "Thinking…", 2000);
    fake.release("after-read");
  });
});

describe("the chat's header while a run works or waits", () => {
  it("counts the run's time up, and Stop in the composer stops the run", async () => {
    await start(["after-read"]);
    await until(() => fake.waitsAt("after-read") && time() !== "");
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    const first = time();
    expect(first).toMatch(/^0:0\d$/);
    await until(() => time() !== first, 2500);
    expect(time()).toMatch(/^0:0\d$/);
    const stop = $("[data-panel] [data-stop]")!;
    expect(stop.querySelector("svg")).not.toBeNull();
    stop.click();
    await until(() => o!.thread.running.length === 0);
    expect(fake.state.entries.find((e) => e.who === "agent" && e.stopped)).toBeDefined();
    // The run stopped before any change: the ask has nothing to show, so its label goes, and the time.
    await until(() => $("[data-flabel]") === null && time() === "");
  });

  it("shows an ask that waits in the queue with its place and Cancel, and Cancel cancels it", async () => {
    await start(["after-read"]);
    fake.prefs = { ...fake.prefs, runsAtOnce: 1 };
    await until(() => fake.waitsAt("after-read"));
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.title}"]`)!);
    o!.textarea.value = "Make the title bigger";
    o!.textarea.dispatchEvent(new Event("input"));
    o!.setCount(1);
    // From the list of asks, a message starts a new ask.
    o!.showList();
    await o!.send();
    await until(() => (o!.thread.queue?.length ?? 0) === 1);
    const queued = o!.thread.queue![0]!;
    await until(() => o!.askId === queued && time() === "Queued · next" && !o!.busy);
    expect($("[data-head] h2")?.textContent).toBe(o!.thread.asks.find((a) => a.id === queued)?.title);
    expect($("[data-head-time]")?.classList.contains("mono")).toBe(false);
    // It has not started: no take bar and no planned takes.
    expect(bar()).toBeNull();
    expect(msg(1)).toBeNull();
    const cancel = $("[data-head-cancel]")!;
    expect(cancel.textContent).toBe("Cancel");
    cancel.click();
    await until(() => o!.thread.queue === undefined);
    // The first run goes on.
    expect(o!.thread.running).toHaveLength(1);
    fake.release("after-read");
  });

  it("keeps Stop in the composer while take 2 is written, and Stop stops the run but keeps take 1", async () => {
    await start(["after-1"]);
    await until(() => fake.waitsAt("after-1"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    expect(states()).toEqual(["ready", "writing", "wait"]);
    $("[data-panel] [data-stop]")!.click();
    await until(() => o!.thread.running.length === 0 && !o!.busy);
    // Take 1 stays open and ready; the take bar stays, and Stop goes.
    expect(fake.state.takes[0]?.state).toBe("open");
    await until(() => $("[data-panel] [data-stop]") === null);
    expect(off(keep())).toBe(false);
  });

  it("in the side-by-side page, shows the title and the time in the chat's header, and the same take bar under it", async () => {
    const column = document.body.appendChild(document.createElement("div"));
    const studio: StudioLink = { win: window, column, owns: () => true, docked: () => {}, leave: () => {} };
    await start(["after-read", "after-1"], studio);
    const head = () => o!.uiRoot.querySelector<HTMLElement>("[data-deck-head]");
    const inHead = (sel: string) => head()?.querySelector<HTMLElement>(sel) ?? null;
    const deckBar = () => o!.uiRoot.querySelector<HTMLElement>("[data-takebar]");
    await until(() => fake.waitsAt("after-read") && inHead("[data-head-time]") !== null);
    expect(inHead(".dtitle")?.textContent).toBe("ProjectCard");
    expect(inHead("[data-head-time]")?.textContent).toMatch(/^0:0\d$/);
    expect(inHead("[data-original], [data-skip], [data-keep], [data-take-tab]")).toBeNull();
    expect(deckBar()).toBeNull();
    // No card on the page.
    expect($(".tcard")).toBeNull();

    // Take 1 is ready: the take bar under the chat's header holds the take's controls.
    await next("after-read", "after-1");
    await until(() => deckBar()?.querySelector("[data-original]") !== null);
    expect(deckBar()!.previousElementSibling).toBe(head());
    expect(deckBar()!.querySelector("[data-keep]")?.getAttribute("aria-disabled")).toBeNull();
    // The time stays while the run works; Stop is in the composer.
    expect(inHead("[data-head-time]")).not.toBeNull();
    const stop = o!.uiRoot.querySelector<HTMLElement>("[data-panel] [data-stop]")!;
    stop.click();
    await until(() => o!.thread.running.length === 0 && !o!.busy);
    await until(() => inHead("[data-head-time]") === null);
    column.remove();
  });
});
