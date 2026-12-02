// @vitest-environment happy-dom
// Takes as they land (T-028): one bar on the frame from the ask to the
// end. The fake server holds its scripted run between takes, so each stage
// can be checked: the tags' states, [O] off then on, ✕ and ✓ off until the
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
const bar = () => $(".framebar");
/** The state class of each take's tag, by number. */
const states = () =>
  $$(".framebar [data-tag]").map((b) => ["wait", "writing", "ready", "gone"].find((c) => b.classList.contains(c)));
const tag = (no: number) => $(`.framebar [data-tag="${no}"]`)!;
const original = () => $(".framebar [data-original]")!;
const skip = () => $(".framebar [data-frame-skip]")!;
const keep = () => $(".framebar [data-frame-keep]")!;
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

describe("takes as they land (T-028)", () => {
  it("shows one bar from the ask, with a tag per take, and only the states change", async () => {
    await start();
    // The status line shows while the chat is open; with it closed, the bar has expand instead.
    o!.setOpen(true);
    await until(() => fake.waitsAt("after-read") && bar() !== null);
    await until(() => o!.thread.seq === fake.state.seq);
    const el = bar()!;
    // While the agent reads: the step on its own line, take 1 next, the rest waiting. Everything else is off.
    expect($(".framebar .fstt")?.textContent).toBe("Reading ProjectCard.tsx");
    expect(states()).toEqual(["writing", "wait", "wait"]);
    expect(tag(1).querySelector(".spin")).not.toBeNull();
    expect(tag(1).getAttribute("aria-label")).toBe("Take 1 · Reading ProjectCard.tsx");
    expect(tag(2).getAttribute("aria-label")).toBe("Take 2 · a ring with the amount left · waits its turn");
    expect(off(original()) && original().classList.contains("wait")).toBe(true);
    expect(off(skip()) && off(keep())).toBe(true);
    // [O] | 1 2 3 ✕ ✓ | note: the note icon is there from the ask on, off until a take has a note (T-030).
    expect($$(".framebar .frow > *").length).toBe(9);
    expect(off($(".framebar [data-frame-note]")!)).toBe(true);

    // Take 1 is written and noted: it is ready, and take 2 gets the spinner.
    await next("after-read", "after-1");
    expect(bar()).toBe(el);
    expect(states()).toEqual(["ready", "writing", "wait"]);
    expect(tag(1).querySelector(".spin")).toBeNull();
    expect(tag(2).querySelector(".spin")).not.toBeNull();
    // The status line goes; the step lives in the spinning tag's tooltip.
    expect($(".framebar .fstat")).toBeNull();
    // The last write went into take 1, so take 2's tooltip names no step yet.
    expect(tag(2).getAttribute("aria-label")).toBe("Take 2 · a ring with the amount left · being written");
    expect(tag(1).getAttribute("aria-label")).toBe("Take 1 · a budget bar");
    expect(tag(1).title).toBe(`Take 1 · a budget bar\n${FAKE_NOTES[0]}`);
    expect(tag(3).getAttribute("aria-label")).toBe("Take 3 · a bigger title · waits its turn");
    // Take 1 shows from its first write, and is pressed; [O] works now; ✕ and ✓ act on take 1.
    expect(pressed(tag(1))).toBe(true);
    expect(off(original()) || original().classList.contains("wait")).toBe(false);
    expect(off(skip()) || off(keep())).toBe(false);
    expect(keep().title).toBe("Keep take 1 and stop the rest");
    expect(skip().title).toBe("Skip take 1. The run goes on.");
    // The newly ready take pulses once.
    expect(tag(1).classList.contains("pulse")).toBe(true);

    // Take 2 is ready; the page stays on take 1.
    await next("after-1", "after-2");
    expect(states()).toEqual(["ready", "ready", "writing"]);
    expect(fake.state.shown).toMatch(/-1$/);
    expect(pressed(tag(1)) && !pressed(tag(2))).toBe(true);

    // The run ends: every tag is ready, and the same bar stays.
    fake.release("after-2");
    await until(() => o!.thread.running === "" && !o!.busy);
    expect(bar()).toBe(el);
    expect(states()).toEqual(["ready", "ready", "ready"]);
    expect(keep().title).toBe("Keep take 1: write it to your files");
    expect($$(".framebar .frow > *").length).toBe(9);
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
    // The plain O on the focused bar works as before.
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
    expect(o!.thread.running).not.toBe("");
    await until(() => states().join(" ") === "ready gone writing");
    expect(tag(2).getAttribute("aria-label")).toBe("Take 2 · skipped");
    await until(() => fake.state.shown.endsWith("-1"));
    fake.release("after-2");
    await until(() => o!.thread.running === "" && !o!.busy);
    expect(states()).toEqual(["ready", "gone", "ready"]);
  });

  it("keeps the shown take with ✓ during the run, which stops the run", async () => {
    await start(["after-1"]);
    await until(() => fake.waitsAt("after-1"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy);
    keep().click();
    await until(() => fake.state.takes[0]?.state === "kept");
    await until(() => o!.thread.running === "" && !o!.busy);
    expect(fake.state.entries.find((e) => e.who === "agent" && e.stopped)).toBeDefined();
    // Every take of the ask is done with: the frame and its bar go.
    await until(() => bar() === null);
    expect(o!.toast?.text).toContain("Kept Take 1");
  });

  it("gives the panel's take bar the same states during the run (T-029)", async () => {
    await start(["after-1", "after-2"]);
    o!.setOpen(true);
    await until(() => fake.waitsAt("after-1"));
    await until(() => o!.thread.seq === fake.state.seq && !o!.busy && $("[data-takebar]") !== null);
    const ptags = () => $$("[data-takebar] .ptags .ptag");
    const pstates = () => ptags().map((b) => ["wait", "writing", "ready", "gone"].find((c) => b.classList.contains(c)));
    expect(pstates()).toEqual(["ready", "writing", "wait"]);
    expect(ptags()[1]!.querySelector(".spin")).not.toBeNull();
    expect(off(ptags()[1]!)).toBe(true);
    expect(pressed(ptags()[0]!)).toBe(true);
    const pkeep = $("[data-takebar] [data-frame-keep]")!;
    expect(off(pkeep)).toBe(false);
    expect(pkeep.dataset.tipMore).toBe("Keep it and stop the rest");
    expect(off($("[data-takebar] [data-original]")!)).toBe(false);
    await next("after-1", "after-2");
    expect(pstates()).toEqual(["ready", "ready", "writing"]);
    // ✕ in the panel skips take 1, and the run goes on.
    $("[data-takebar] [data-frame-skip]")!.click();
    await until(() => fake.state.takes.find((t) => t.no === 1)?.state === "skipped" && !o!.busy);
    await until(() => pstates()[0] === "gone");
    expect(o!.thread.running).not.toBe("");
    fake.release("after-2");
    await until(() => o!.thread.running === "" && !o!.busy);
    expect(pstates()).toEqual(["gone", "ready", "ready"]);
  });
});
