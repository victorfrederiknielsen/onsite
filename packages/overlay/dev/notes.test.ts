// @vitest-environment happy-dom
// The note of a take on its frame (T-024): a speech-bubble pin on the main
// element for the chosen take's note, a card with the take's name and the
// note as text, the note in each take's tooltip, and nothing for a take
// with no note.

import type { ThreadState, WsEventName, WsEvents } from "@onsite/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { httpClient } from "../src/client.ts";
import { Overlay } from "../src/overlay.ts";
import { emptyState, FAKE_NOTES, FakeHot, FakeOnsite, fakeFetch, PAGE_STAMPS } from "./fake-server.ts";

const until = async (f: () => boolean, ms = 3000) => {
  for (let t = 0; t < ms && !f(); t += 5) await new Promise((r) => setTimeout(r, 5));
  if (!f()) throw new Error("timed out");
};

const PAGE = `
  <main data-onsite-src="src/pages/Projects.tsx:12:5" data-onsite-comp="Projects">
    <h1 data-onsite-src="${PAGE_STAMPS.title}" data-onsite-comp="Projects">Projects</h1>
    <article class="card" data-onsite-src="${PAGE_STAMPS.card}" data-onsite-comp="ProjectCard">
      <div data-onsite-src="${PAGE_STAMPS.budget}" data-onsite-comp="ProjectCard">Budget €42,000</div>
    </article>
  </main>`;

/** Every attribute of every app element, to prove the overlay sets none. */
const appAttributes = () =>
  [...document.body.querySelectorAll("*")].map((el) => [...el.attributes].map((a) => `${a.name}=${a.value}`).join(" "));

const at = "2026-11-28T10:00:00Z";
/** Agent text that must stay text. */
const EVIL = 'A ring puts the amount left first. <img src=x onerror="alert(1)"> It keeps the card calm and short.';

let o: Overlay | null = null;
let fake: FakeOnsite;
let hot: FakeHot;

function mount(initial?: ThreadState, pace = 2) {
  hot = new FakeHot();
  fake = new FakeOnsite(
    <E extends WsEventName>(event: E, data: WsEvents[E]) => queueMicrotask(() => hot.emit(event, data)),
    pace,
    initial,
  );
  o = new Overlay({ client: httpClient({ fetch: fakeFetch(fake) }), hot, updateWait: 20 });
  return o;
}

const $ = (sel: string) => o!.shadow.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...o!.shadow.querySelectorAll<HTMLElement>(sel)];

/** A finished run on the budget with two open takes, take 1 shown. `notes` gives each take's note, or none. */
function done(notes: Array<string | undefined>): ThreadState {
  const s = emptyState();
  s.entries = [
    {
      id: "r1",
      at,
      who: "person",
      kind: "takes",
      text: "Make the budget clearer",
      selection: [{ src: PAGE_STAMPS.budget }],
      steps: [],
    },
    { id: "r1", at, who: "agent", kind: "takes", text: "Done.", takes: [1, 2] },
  ];
  s.takes = notes.map((note, i) => ({
    id: `r1-${i + 1}`,
    no: i + 1,
    of: "r1",
    state: "open" as const,
    files: [],
    label: ["a bar", "a ring"][i],
    ...(note ? { note } : {}),
  }));
  s.shown = "r1-1";
  s.showing = ["r1-1"];
  return s;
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

describe("the note of a take", () => {
  it("shows a speech-bubble pin for the chosen take's note, and a card with the take and the note as text", async () => {
    const before = appAttributes();
    mount(done(["A bar fills as the budget is used, so the amount left shows at a glance.", EVIL]));
    await until(() => $(".framebar") !== null && $(".notepin") !== null);
    const pin = $(".notepin")!;
    // A bubble, not a number: the comment icon and no text.
    expect(pin.textContent).toBe("");
    expect(pin.querySelector("svg")).not.toBeNull();
    expect(pin.getAttribute("aria-label")).toBe("Note on Take 1");
    expect(pin.getAttribute("aria-expanded")).toBe("false");
    expect(pin.getAttribute("data-notepin")).toBe("r1");
    expect($$(".notepin")).toHaveLength(1);
    expect($(".notecard")).toBeNull();

    pin.click();
    await until(() => $(".notecard") !== null);
    expect($(".notecard .notehead")?.textContent).toBe("Take 1 · a bar");
    expect($(".notecard .text")?.textContent).toBe(
      "A bar fills as the budget is used, so the amount left shows at a glance.",
    );
    expect($(".notepin")?.getAttribute("aria-expanded")).toBe("true");
    expect($(".notepin")?.classList.contains("on")).toBe(true);

    // Switching the take switches the note; the agent's text stays text.
    $$(".framebar [data-take]")[1]!.click();
    await until(() => $(".notecard .notehead")?.textContent === "Take 2 · a ring");
    expect($(".notecard .text")?.textContent).toBe(EVIL);
    expect($(".notecard img")).toBeNull();

    // A second click on the pin closes the card.
    $(".notepin")!.click();
    await until(() => $(".notecard") === null);
    expect(appAttributes()).toEqual(before);
  });

  it("closes the card on Escape at the pin, and on a press outside it", async () => {
    mount(done(["A bar fills as the budget is used, so the amount left shows at a glance.", undefined]));
    await until(() => $(".notepin") !== null);
    $(".notepin")!.click();
    await until(() => $(".notecard") !== null);
    $(".notepin")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true }),
    );
    await until(() => $(".notecard") === null);

    $(".notepin")!.click();
    await until(() => $(".notecard") !== null);
    // A press inside the card keeps it open.
    $(".notecard")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    expect($(".notecard")).not.toBeNull();
    document.querySelector("h1")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await until(() => $(".notecard") === null);
  });

  it("shows no pin for a take with no note, and the bar still works", async () => {
    mount(done(["A bar fills as the budget is used, so the amount left shows at a glance.", undefined]));
    await until(() => $(".notepin") !== null);
    $$(".framebar [data-take]")[1]!.click();
    await until(() => fake.state.shown === "r1-2" && $(".notepin") === null);
    expect($(".framebar")).not.toBeNull();
  });

  it("shows no pin at all for a log with no notes", async () => {
    mount(done([undefined, undefined]));
    await until(() => $(".framebar") !== null);
    expect($(".notepin")).toBeNull();
    expect($$(".framebar [data-take]").map((b) => b.title)).toEqual(["Take 1 · a bar", "Take 2 · a ring"]);
  });

  it("puts each take's note in its tooltip in the panel's take switch", async () => {
    mount(done(["A bar fills as the budget is used, so the amount left shows at a glance.", undefined]));
    o!.setOpen(true);
    await until(() => $("[data-takebar] [data-take]") !== null);
    // The tooltip's first line names the take; the note is its second line (T-029).
    expect($$("[data-takebar] [data-take]").map((b) => [b.dataset.tip, b.dataset.tipMore ?? ""])).toEqual([
      ["Take 1 · a bar", "A bar fills as the budget is used, so the amount left shows at a glance."],
      ["Take 2 · a ring", ""],
    ]);
  });

  it("shows the note pin once a run's note arrives, during the run and after it", async () => {
    mount(undefined, 40);
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!);
    o!.textarea.value = "Make the budget easier to read";
    o!.textarea.dispatchEvent(new Event("input"));
    o!.setCount(2);
    await o!.send();
    await until(() => $(".notepin") !== null);
    // The run still works: the pin shows beside the bar, which the run has from the ask on (T-028).
    expect(o!.thread.running).not.toBe("");
    expect($(".framebar")).not.toBeNull();
    await until(() => o!.thread.running === "" && $(".framebar") !== null, 5000);
    $(".notepin")!.click();
    await until(() => $(".notecard") !== null);
    expect($(".notecard .notehead")?.textContent).toBe("Take 1 · a budget bar");
    expect($(".notecard .text")?.textContent).toBe(FAKE_NOTES[0]);
  });
});
