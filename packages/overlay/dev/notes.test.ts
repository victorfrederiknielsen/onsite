// @vitest-environment happy-dom
// The card of a take's note: outside the frame, next to the bar.
// It opens on its own for the shown take once the take is ready, switches
// with the take, and closes with ✕, Escape or the note icon; the choice
// holds for every bar and across reloads in the tab. It shows the title,
// the why line, the points with **bold**, and the options. A moved option
// goes to Onsite; the refine line sends an ask with the take as its base.
// Agent text stays text, and the app's elements get no attribute.

import type { NoteCard, OptionView, TakeView, ThreadState, WsEventName, WsEvents } from "@onsite/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { httpClient } from "../src/client.ts";
import { Overlay } from "../src/overlay.ts";
import { emptyState, FAKE_CARDS, FAKE_OPTIONS, FakeHot, FakeOnsite, fakeFetch, PAGE_STAMPS } from "./fake-server.ts";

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
const EVIL = 'A ring <img src=x onerror="alert(1)">';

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
const card = () => $(".tcard");
const noteIcon = () => $(".framebar [data-frame-note]")!;

/** A finished run on the budget with two open takes, take 1 shown. Each take gets the note given, or none. */
function done(notes: Array<{ card?: NoteCard; note?: string; options?: OptionView[] } | undefined>): ThreadState {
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
  s.takes = notes.map(
    (n, i): TakeView => ({
      id: `r1-${i + 1}`,
      no: i + 1,
      of: "r1",
      version: 1,
      line: `r1-${i + 1}`,
      state: "open",
      files: [],
      label: ["a bar", "a ring"][i]!,
      ...(n?.card ? { card: n.card, note: n.card.why } : {}),
      ...(n?.note ? { note: n.note } : {}),
      ...(n?.options ? { options: structuredClone(n.options) } : {}),
    }),
  );
  s.shown = "r1-1";
  s.showing = ["r1-1"];
  return s;
}

const withOptions = () =>
  done([{ card: FAKE_CARDS[0]!, options: [...FAKE_OPTIONS] }, { card: { ...FAKE_CARDS[1]!, title: EVIL } }]);

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = PAGE;
});
afterEach(() => {
  o?.destroy();
  o = null;
  fake.close();
});

describe("the card of a take's note", () => {
  it("opens on its own for the shown take, with the title, the why line, the points and the options", async () => {
    const before = appAttributes();
    mount(withOptions());
    await until(() => card() !== null);
    const c = card()!;
    expect(c.getAttribute("role")).toBe("dialog");
    expect(c.getAttribute("aria-label")).toBe("Note on take 1");
    expect(c.querySelector("h3")?.textContent).toBe("A budget bar");
    expect(c.querySelector(".why")?.textContent).toBe(FAKE_CARDS[0]!.why);
    // The points, with **bold** as strong text.
    const points = [...c.querySelectorAll("li")];
    expect(points.map((p) => p.textContent)).toEqual([
      "A bar under the budget fills as it is used",
      "The amount left sits next to the bar",
    ]);
    expect(points[0]!.querySelector("strong")?.textContent).toBe("A bar");
    // Options: a choice as small buttons, a range as a slider with its value.
    expect(c.querySelector(".opts h4")?.textContent).toBe("Options");
    const fill = [...c.querySelectorAll<HTMLButtonElement>('[data-option="fill"]')];
    expect(fill.map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["Solid", "true"],
      ["Striped", "false"],
    ]);
    const range = c.querySelector<HTMLInputElement>('input[type="range"][data-option="height"]')!;
    expect([range.min, range.max, range.step, range.value]).toEqual(["4", "16", "2", "8"]);
    expect(c.querySelector('[data-op="height"] output')?.textContent).toBe("8 px");
    // The refine line, with no chips yet.
    expect(c.querySelector<HTMLInputElement>("[data-card-refine]")?.placeholder).toBe("Refine take 1");
    expect(c.querySelector<HTMLElement>("[data-card-chips]")?.hidden).toBe(true);
    // The note icon on the bar is pressed while the card shows.
    expect(noteIcon().getAttribute("aria-pressed")).toBe("true");
    // Switching the take switches the card; the agent's text stays text.
    $$(".framebar [data-take]")[1]!.click();
    await until(() => card()?.getAttribute("data-take") === "r1-2");
    expect(card()!.querySelector("h3")?.textContent).toBe(EVIL);
    expect(card()!.querySelector("img")).toBeNull();
    expect(card()!.querySelector(".opts")).toBeNull();
    expect(appAttributes()).toEqual(before);
  });

  it("shows an older plain note as one paragraph, with the take's label as the title", async () => {
    mount(done([{ note: "A bar fills as the budget is used, so the amount left shows at a glance." }, undefined]));
    await until(() => card() !== null);
    expect(card()!.querySelector("h3")?.textContent).toBe("a bar");
    expect(card()!.querySelector(".text")?.textContent).toBe(
      "A bar fills as the budget is used, so the amount left shows at a glance.",
    );
    expect(card()!.querySelector("ul")).toBeNull();
  });

  it("shows no card for a take with no note; the note icon is off and the bar still works", async () => {
    mount(done([{ card: FAKE_CARDS[0]! }, undefined]));
    await until(() => card() !== null);
    $$(".framebar [data-take]")[1]!.click();
    await until(() => fake.state.shown === "r1-2" && card() === null);
    expect(noteIcon().getAttribute("aria-disabled")).toBe("true");
    expect($(".framebar")).not.toBeNull();
  });

  it("closes with ✕, Escape or the note icon, for every bar, and stays closed after a reload in the tab", async () => {
    mount(withOptions());
    await until(() => card() !== null);
    card()!.querySelector<HTMLElement>("[data-card-close]")!.click();
    await until(() => card() === null);
    expect(noteIcon().getAttribute("aria-pressed")).toBe("false");
    expect(noteIcon().getAttribute("aria-label")).toBe("Open the note");
    expect(sessionStorage.getItem("onsite:cards")).toBe("closed");
    // A switch of the take keeps it closed.
    $$(".framebar [data-take]")[1]!.click();
    await until(() => fake.state.shown === "r1-2");
    expect(card()).toBeNull();
    // A reload keeps it closed.
    const s = structuredClone(fake.state);
    o!.destroy();
    fake.close();
    mount(s);
    await until(() => $(".framebar") !== null);
    expect(card()).toBeNull();
    // The note icon opens it again, and Escape in the card closes it.
    noteIcon().click();
    await until(() => card() !== null);
    expect(sessionStorage.getItem("onsite:cards")).toBeNull();
    card()!
      .querySelector("[data-card-refine]")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true }));
    await until(() => card() === null);
    noteIcon().click();
    await until(() => card() !== null);
    noteIcon().click();
    await until(() => card() === null);
  });

  it("moves an option: the card shows the value in orange with a chip, and Onsite gets the move", async () => {
    mount(withOptions());
    await until(() => card() !== null);
    const c = card()!;
    c.querySelector<HTMLElement>('[data-option="fill"][data-value="striped"]')!.click();
    await until(() => fake.moves.length === 1);
    expect(fake.moves[0]).toEqual({ take: "r1-1", option: "fill", value: "striped" });
    await until(() => o!.thread.takes[0]!.options?.[0]?.value === "striped");
    expect(c.querySelector('[data-value="striped"]')?.getAttribute("aria-pressed")).toBe("true");
    const range = c.querySelector<HTMLInputElement>('input[data-option="height"]')!;
    range.value = "12";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    // While the person drags, the value shows at once, in orange; nothing goes to Onsite yet.
    const out = c.querySelector<HTMLElement>('[data-op="height"] output')!;
    expect(out.textContent).toBe("12 px");
    expect(out.classList.contains("moved")).toBe(true);
    expect(fake.moves).toHaveLength(1);
    range.dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => fake.moves.length === 2);
    expect(fake.moves[1]).toEqual({ take: "r1-1", option: "height", value: 12 });
    await until(() => o!.thread.takes[0]!.options?.[1]?.value === 12);
    // The same card stays: the state update gave it the new values.
    expect(card()).toBe(c);
    expect([...c.querySelectorAll(".tchip")].map((x) => x.textContent)).toEqual([
      "Bar fill: Striped",
      "Bar height: 12 px",
    ]);
  });

  it("turns the options off while the page shows the original, and keeps the card", async () => {
    mount(withOptions());
    await until(() => card() !== null);
    $(".framebar [data-original]")!.click();
    await until(() => fake.state.showing.length === 0 && card()?.classList.contains("off") === true);
    expect(card()!.getAttribute("data-take")).toBe("r1-1");
    expect([...card()!.querySelectorAll<HTMLElement>("[data-option]")].every((el) => el.hasAttribute("disabled"))).toBe(
      true,
    );
    card()!.querySelector<HTMLElement>('[data-value="striped"]')!.click();
    await new Promise((r) => setTimeout(r, 30));
    expect(fake.moves).toEqual([]);
  });

  it("sends a refine with the moved options and the words, with the take as its base", async () => {
    mount(withOptions());
    await until(() => card() !== null);
    const c = card()!;
    const input = c.querySelector<HTMLInputElement>("[data-card-refine]")!;
    const send = c.querySelector<HTMLElement>("[data-card-send]")!;
    // Neither a chip nor a word: nothing goes.
    send.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(fake.asks).toEqual([]);
    // Only words.
    input.value = "Make it calmer";
    send.click();
    await until(() => fake.asks.length === 1);
    expect(fake.asks[0]).toEqual({ message: "Refine take 1. Make it calmer", count: 1, base: "r1-1" });
    await until(() => input.value === "");
    // The ask shows in the thread like any ask.
    await until(() => o!.thread.entries.some((e) => e.who === "person" && e.text === "Refine take 1. Make it calmer"));
  });

  it("sends a refine with only the chips", async () => {
    mount(withOptions());
    await until(() => card() !== null);
    card()!.querySelector<HTMLElement>('[data-value="striped"]')!.click();
    await until(() => o!.thread.takes[0]!.options?.[0]?.value === "striped");
    card()!.querySelector<HTMLElement>("[data-card-send]")!.click();
    await until(() => fake.asks.length === 1);
    expect(fake.asks[0]?.message).toBe("Refine take 1. Bar fill: Striped.");
  });

  it("opens on its own once a run's take is noted, during the run", async () => {
    mount(undefined, 40);
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!);
    o!.textarea.value = "Make the budget easier to read";
    o!.textarea.dispatchEvent(new Event("input"));
    o!.setCount(2);
    await o!.send();
    await until(() => card() !== null, 5000);
    // The run still works: the card shows beside the bar, which the run has from the ask on.
    expect(o!.thread.running).not.toEqual([]);
    expect(card()!.querySelector("h3")?.textContent).toBe(FAKE_CARDS[0]!.title);
    await until(() => o!.thread.running.length === 0, 5000);
    expect(card()).not.toBeNull();
  });
});
