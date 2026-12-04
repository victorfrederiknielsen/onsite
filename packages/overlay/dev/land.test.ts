// @vitest-environment happy-dom
// Takes as they land: the card of the ask from the ask to the end. The
// fake server holds its scripted run between takes, so each stage can be
// checked: the tabs' states, Original off then on, ✕ and ✓ off until the
// shown take is ready, ⌥O, Left and Right over the ready takes only, ✕
// during the run, and ✓ that stops the run.

import type { WsEventName, WsEvents } from "@onsite/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { httpClient } from "../src/client.ts";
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
const bar = () => $(".tcard");
/** The state class of each take's tab, by number. */
const states = () =>
  $$(".tcard [data-take-tab]").map((b) => ["wait", "writing", "ready", "gone"].find((c) => b.classList.contains(c)));
const tag = (no: number) => $(`.tcard [data-take-tab="${no}"]`)!;
const original = () => $(".tcard [data-original]")!;
const skip = () => $(".tcard [data-card-skip]")!;
const keep = () => $(".tcard [data-card-keep]")!;
const off = (el: HTMLElement) => el.getAttribute("aria-disabled") === "true";
const pressed = (el: HTMLElement) => el.getAttribute("aria-pressed") === "true";
/** A key press, as the browser sends it: ⌥O is code KeyO, whatever character the layout types. */
const press = (el: EventTarget, init: KeyboardEventInit) => {
  const e = new KeyboardEvent("keydown", { bubbles: true, composed: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};
const optionO = (el: EventTarget) => press(el, { key: "ø", code: "KeyO", altKey: true });

/** Mounts the overlay and sends an ask of three takes on the budget, with the run held at the gates. */
async function start(gates = ["after-read", "after-1", "after-2"]) {
  const h = new FakeHot();
  hot = h;
  fake = new FakeOnsite(
    <E extends WsEventName>(event: E, data: WsEvents[E]) => queueMicrotask(() => h.emit(event, data)),
    2,
  );
  for (const g of gates) fake.hold(g);
  o = new Overlay({ client: httpClient({ fetch: fakeFetch(fake) }), hot, updateWait: 20 });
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
  it("shows one card from the ask, with a tab per take, and only the states change", async () => {
    await start();
    await until(() => fake.waitsAt("after-read") && bar() !== null);
    await until(() => o!.thread.seq === fake.state.seq);
    const el = bar()!;
    // While the agent reads: the step on its own line, take 1 next, the rest waiting. Everything else is off.
    expect($(".tcard .tstep")?.textContent).toBe("Reading ProjectCard.tsx");
    expect(states()).toEqual(["writing", "wait", "wait"]);
    expect(tag(1).querySelector(".spin")).not.toBeNull();
    expect(tag(1).getAttribute("aria-label")).toBe("Take 1 · Reading ProjectCard.tsx");
    expect(tag(2).getAttribute("aria-label")).toBe("Take 2 · a ring with the amount left · waits its turn");
    expect(off(original())).toBe(true);
    expect(off(skip()) && off(keep())).toBe(true);
    // The label is the white working pill with a spinner and the ask's title.
    const label = $("[data-flabel]")!;
    expect(label.dataset.state).toBe("working");
    expect(label.querySelector(".spin")).not.toBeNull();
    expect(label.textContent).toBe("ProjectCard");

    // Take 1 is written and noted: it is ready, and take 2 gets the spinner.
    await next("after-read", "after-1");
    expect(bar()).toBe(el);
    expect(states()).toEqual(["ready", "writing", "wait"]);
    expect(tag(1).querySelector(".spin")).toBeNull();
    expect(tag(2).querySelector(".spin")).not.toBeNull();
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
    // The body shows take 1's note, and the step while the run works.
    expect($(".tcard .ttitle h3")?.textContent).toBe("A budget bar");
    expect($(".tcard .tstep")?.hidden).toBe(false);

    // Take 2 is ready; the page stays on take 1.
    await next("after-1", "after-2");
    expect(states()).toEqual(["ready", "ready", "writing"]);
    expect(fake.state.shown).toMatch(/-1$/);
    expect(pressed(tag(1)) && !pressed(tag(2))).toBe(true);

    // The run ends: every tab is ready, the step goes, and the same card stays.
    fake.release("after-2");
    await until(() => o!.thread.running.length === 0 && !o!.busy);
    expect(bar()).toBe(el);
    expect(states()).toEqual(["ready", "ready", "ready"]);
    expect(keep().title).toBe("Keep take 1: write it to your files");
    expect($(".tcard .tstep")?.hidden).toBe(true);
    expect($("[data-flabel]")!.dataset.state).toBe("ready");
  });

  it("keeps ✕ and ✓ off while the shown take is written, and passes over takes that are not ready", async () => {
    await start(["after-1", "after-2"]);
    await until(() => fake.waitsAt("after-1"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    bar()!.focus();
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
    await until(() => fake.waitsAt("after-read") && bar() !== null);
    // No take is ready: ⌥O does nothing yet.
    optionO(document.body);
    await sleep(20);
    expect(pressed(original())).toBe(false);
    await next("after-read", "after-1");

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
    o!.setOpen(true);
    await until(() => o!.textarea.isConnected);
    o!.textarea.focus();
    e = optionO(o!.textarea);
    expect(e.defaultPrevented).toBe(true);
    await until(() => fake.state.shown.endsWith("-1") && !o!.busy);
    expect(pressed(original())).toBe(false);
    // The plain O in the focused card works as before.
    bar()!.focus();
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
    // Every take of the ask is done with: the frame and its bar go.
    await until(() => bar() === null);
    expect(o!.toast?.text).toContain("Kept Take 1");
  });

  it("has no take bar in the panel: the card holds the controls", async () => {
    await start(["after-1"]);
    o!.setOpen(true);
    await until(() => fake.waitsAt("after-1"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    expect($("[data-panel]")).not.toBeNull();
    expect($("[data-panel] [data-take], [data-panel] [data-original]")).toBeNull();
    expect(bar()).not.toBeNull();
    fake.release("after-1");
  });
});

describe("what the run does now", () => {
  const label = () => $("[data-flabel]")!;
  const now = () => $("[data-now]")?.textContent ?? null;

  it("shows the file that the agent writes, with its size, wherever the step shows, until the write lands", async () => {
    await start(["writing-1"]);
    o!.setOpen(true);
    await until(() => fake.waitsAt("writing-1"));
    const line = "Editing take 1 · ProjectCard.tsx · 3.2 kB";
    await until(() => $(".tcard .tstep")?.textContent === line);
    // The tab of the take, the label and the ask's chat say it too.
    expect(tag(1).getAttribute("aria-label")).toBe(line);
    expect(label().getAttribute("aria-label")).toBe(`ProjectCard, working: ${line}. Open its card.`);
    expect(now()).toBe(line);
    expect($("[data-now]")?.classList.contains("write")).toBe(true);
    // The write lands: the step is the logged write, and the line of what it does now goes.
    fake.release("writing-1");
    await until(() => $(".tcard .tstep")?.textContent === "Writing take 1 · ProjectCard.tsx");
    expect(now()).toBeNull();
  });

  it("says that the run waits for Claude when no data came for 30 s, with the time growing, and shows thinking", async () => {
    await start(["after-read"]);
    o!.setOpen(true);
    await until(() => fake.waitsAt("after-read"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    const run = o!.thread.running[0]!;
    const waiting = (s: string) => /^Waiting for Claude · 0:4\d$/.test(s);
    hot.emit("onsite:text", { run, text: "", dataAt: new Date(Date.now() - 45_000).toISOString() });
    await until(() => waiting($(".tcard .tstep")?.textContent ?? ""));
    const first = $(".tcard .tstep")!.textContent;
    expect(waiting(now() ?? "")).toBe(true);
    expect(label().getAttribute("aria-label")).toContain("ProjectCard, working: Waiting for Claude · 0:4");
    // The time counts up while nothing comes.
    await until(() => $(".tcard .tstep")?.textContent !== first, 2500);
    expect(waiting($(".tcard .tstep")!.textContent ?? "")).toBe(true);
    // Data comes: the model thinks.
    hot.emit("onsite:text", { run, text: "", step: { type: "thinking" }, dataAt: new Date().toISOString() });
    await until(() => $(".tcard .tstep")?.textContent === "Thinking…");
    expect(now()).toBe("Thinking…");
    // Under 30 s with no step: the last logged step again.
    hot.emit("onsite:text", { run, text: "", dataAt: new Date(Date.now() - 20_000).toISOString() });
    await until(() => $(".tcard .tstep")?.textContent === "Reading ProjectCard.tsx");
    expect(now()).toBeNull();
    fake.release("after-read");
  });
});
