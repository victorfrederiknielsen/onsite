// @vitest-environment happy-dom
// The take messages of an ask's chat. A click on the frame's label opens
// the chat. The message of the take that the page shows has an orange
// edge, no tag, and holds the title, the why line, the points with
// **bold**, and the options; another take has Show. A moved option goes to Onsite and shows
// as a chip in the composer; the composer's message refines the take.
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
const label = () => $("[data-flabel]")!;
const tab = (no: number) => $(`[data-takebar] [data-take-tab="${no}"]`)!;
/** The take message of a take in the chat, by its number, in the turn of the run that made it. */
const msg = (no: number, run = "r1") => $(`[data-run="${run}"] [data-take-msg="${no}"]`);
/** Clicks the ask's label: the ask is selected and its chat opens. */
async function openChat() {
  await until(() => $("[data-flabel]") !== null);
  label().click();
  await until(() => msg(1) !== null);
}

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

describe("the take messages in an ask's chat", () => {
  it("shows the shown take open, with its title, why line, points and options; another take has Show", async () => {
    const before = appAttributes();
    mount(withOptions());
    await until(() => $("[data-flabel]") !== null);
    // No card on the page: only the label.
    expect($(".tcard")).toBeNull();
    await openChat();
    const one = msg(1)!;
    expect(one.classList.contains("on")).toBe(true);
    expect(one.getAttribute("aria-label")).toBe("Take 1, showing: A budget bar");
    expect(one.querySelector(".tmtitle")?.textContent).toBe("A budget bar");
    // No "Showing" tag: the orange edge and the filled badge say it. Its head holds the badge and the title only.
    expect(one.textContent).not.toContain("Showing");
    expect([...one.querySelector(".tmhead")!.children].map((c) => c.className)).toEqual(["tmno", "tmtitle"]);
    expect(one.querySelector("[data-show-take]")).toBeNull();
    expect(one.querySelector(".tmsum")?.textContent).toBe(FAKE_CARDS[0]!.why);
    // The points, with **bold** as strong text.
    const points = [...one.querySelectorAll("li")];
    expect(points.map((p) => p.textContent)).toEqual([
      "A bar under the budget fills as it is used",
      "The amount left sits next to the bar",
    ]);
    expect(points[0]!.querySelector("strong")?.textContent).toBe("A bar");
    // Options: a choice as small buttons, a range as a slider with its value.
    expect(one.querySelector(".opts h4")?.textContent).toBe("Options");
    const fill = [...one.querySelectorAll<HTMLButtonElement>('[data-option="fill"]')];
    expect(fill.map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["Solid", "true"],
      ["Striped", "false"],
    ]);
    const range = one.querySelector<HTMLInputElement>('input[type="range"][data-option="height"]')!;
    expect([range.min, range.max, range.step, range.value]).toEqual(["4", "16", "2", "8"]);
    expect(one.querySelector('[data-op="height"] output')?.textContent).toBe("8 px");
    // The options have their own slot: the composer keeps its text field.
    expect(one.querySelector("textarea")).toBeNull();
    expect(o!.textarea.closest(".composer")).not.toBeNull();
    // Take 2 does not show: folded to its title and one line, with Show. The agent's text stays text.
    const two = msg(2)!;
    expect(two.classList.contains("on")).toBe(false);
    expect(two.querySelector(".tmtitle")?.textContent).toBe(EVIL);
    expect(two.querySelector("img")).toBeNull();
    expect(two.querySelector(".tmsum.one")?.textContent).toBe(FAKE_CARDS[1]!.why);
    expect(two.querySelector("li")).toBeNull();
    // The label says that its chat shows.
    expect(label().getAttribute("aria-expanded")).toBe("true");
    // Show shows take 2: its message gets the orange edge, and take 1's gets Show.
    two.querySelector<HTMLElement>("[data-show-take]")!.click();
    await until(() => fake.state.shown === "r1-2" && msg(2)?.classList.contains("on") === true && !o!.busy);
    expect(msg(2)).toBe(two);
    expect(msg(1)?.querySelector("[data-show-take]")?.textContent).toBe("Show");
    expect(msg(1)?.querySelector(".opts")).toBeNull();
    expect(appAttributes()).toEqual(before);
  });

  it("shows an older plain note as one line, with the take's label as the title", async () => {
    mount(done([{ note: "A bar fills as the budget is used, so the amount left shows at a glance." }, undefined]));
    await openChat();
    expect(msg(1)!.querySelector(".tmtitle")?.textContent).toBe("a bar");
    expect(msg(1)!.querySelector(".tmsum")?.textContent).toBe(
      "A bar fills as the budget is used, so the amount left shows at a glance.",
    );
    expect(msg(1)!.querySelector("ul")).toBeNull();
  });

  it("shows a take with no note by its label, and its controls still work", async () => {
    mount(done([{ card: FAKE_CARDS[0]! }, undefined]));
    await openChat();
    expect(msg(2)!.querySelector(".tmtitle")?.textContent).toBe("a ring");
    tab(2).click();
    await until(() => fake.state.shown === "r1-2" && msg(2)?.classList.contains("on") === true && !o!.busy);
    expect(msg(2)!.querySelector(".tmsum")).toBeNull();
    expect($("[data-takebar] [data-keep]")?.getAttribute("aria-disabled")).toBeNull();
    expect($("[data-takebar] [data-keep]")?.getAttribute("aria-label")).toBe("Keep take 2");
  });

  it("opens the note of a take that does not show, and folds it again", async () => {
    mount(withOptions());
    await openChat();
    const title = msg(2)!.querySelector<HTMLElement>("[data-take-open]")!;
    expect(title.getAttribute("aria-expanded")).toBe("false");
    title.click();
    await until(() => msg(2)?.querySelectorAll("li").length === 2);
    expect(msg(2)!.querySelector("[data-take-open]")?.getAttribute("aria-expanded")).toBe("true");
    // Its options stay with the take that shows.
    expect(msg(2)!.querySelector(".opts")).toBeNull();
    expect(fake.state.shown).toBe("r1-1");
    msg(2)!.querySelector<HTMLElement>("[data-take-open]")!.click();
    await until(() => msg(2)?.querySelector("li") === null);
  });

  it("moves an option: the value shows in orange, the composer gets a chip, and Onsite gets the move", async () => {
    mount(withOptions());
    await openChat();
    const one = msg(1)!;
    one.querySelector<HTMLElement>('[data-option="fill"][data-value="striped"]')!.click();
    await until(() => fake.moves.length === 1);
    expect(fake.moves[0]).toEqual({ take: "r1-1", option: "fill", value: "striped" });
    await until(() => o!.thread.takes[0]!.options?.[0]?.value === "striped");
    expect(one.querySelector('[data-value="striped"]')?.getAttribute("aria-pressed")).toBe("true");
    const range = one.querySelector<HTMLInputElement>('input[data-option="height"]')!;
    range.value = "12";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    // While the person drags, the value shows at once, in orange; nothing goes to Onsite yet.
    const out = one.querySelector<HTMLElement>('[data-op="height"] output')!;
    expect(out.textContent).toBe("12 px");
    expect(out.classList.contains("moved")).toBe(true);
    expect(fake.moves).toHaveLength(1);
    range.dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => fake.moves.length === 2);
    expect(fake.moves[1]).toEqual({ take: "r1-1", option: "height", value: 12 });
    await until(() => o!.thread.takes[0]!.options?.[1]?.value === 12);
    // The same slider stays: the state update gave it the new values.
    expect(msg(1)!.querySelector('input[data-option="height"]')).toBe(range);
    await until(() => $$("[data-moved]").length === 2);
    expect($$("[data-moved]").map((x) => x.textContent)).toEqual(["Bar fill: Striped", "Bar height: 12 px"]);
  });

  it("has no options while the page shows the original: no take message shows", async () => {
    mount(withOptions());
    await openChat();
    $("[data-takebar] [data-original]")!.click();
    await until(() => fake.state.showing.length === 0 && !o!.busy && msg(1)?.classList.contains("on") === false);
    expect($$(".tmsg.on")).toHaveLength(0);
    expect($(".opts")).toBeNull();
    expect($("[data-refine-chip]")).toBeNull();
  });

  it("shows no number badge with one take, and its refine chip names no take", async () => {
    mount(done([{ card: FAKE_CARDS[0]! }]));
    await openChat();
    const one = msg(1)!;
    // One take: no badge, as the take bar has no tabs. The title starts at the message's left edge.
    expect(one.querySelector(".tmno")).toBeNull();
    expect(one.classList.contains("solo")).toBe(true);
    expect(one.querySelector(".tmhead")!.firstElementChild?.classList.contains("tmtitle")).toBe(true);
    // The aria-label still names the take.
    expect(one.getAttribute("aria-label")).toBe("Take 1, showing: A budget bar");
    o!.textarea.value = "Make it calmer";
    o!.textarea.dispatchEvent(new Event("input"));
    await o!.send();
    await until(() => $$("[data-run] .rchip").length === 1);
    expect($("[data-run] .rchip")?.textContent).toBe("Refine");
    await until(() => o!.thread.running.length === 0 && !o!.busy);
    expect($$("[data-take-msg] .tmno")).toHaveLength(0);
  });

  it("sends a refine from the composer: the words, or the moved options and the words", async () => {
    mount(withOptions());
    await openChat();
    expect($("[data-refine-chip]")?.textContent).toBe("Refine · Take 1");
    // Neither a chip nor a word: nothing goes.
    await o!.send();
    expect(fake.asks).toEqual([]);
    o!.textarea.value = "Make it calmer";
    o!.textarea.dispatchEvent(new Event("input"));
    await o!.send();
    await until(() => fake.asks.length === 1);
    // It goes to the ask, which shows take 1: the next version of the take.
    expect(fake.asks[0]).toMatchObject({ message: "Make it calmer", ask: "r1" });
    await until(() => o!.textarea.value === "");
    // The refine's turn has a chip over the message, and its reply holds the new version's message.
    await until(() => $$("[data-run] .rchip").length === 1 && o!.thread.running.length === 0 && !o!.busy);
    const run = fake.state.takes.at(-1)!.of;
    expect($(`[data-run="${run}"] .rchip`)?.textContent).toBe("Refine · Take 1");
    await until(() => msg(1, run)?.classList.contains("on") === true);
    // The version that shows has no version tag: the take bar says it. Its aria-label keeps it.
    expect(msg(1, run)!.querySelector(".tmver")).toBeNull();
    expect(msg(1, run)!.getAttribute("aria-label")).toMatch(/^Take 1, version 2, showing/);
    // The first version's message stays in its own turn, folded, with Show and its version: Show brings v1 back.
    expect(msg(1)!.querySelector(".tmver")?.textContent).toBe("v1");
    expect(msg(1)!.querySelector("[data-show-take]")?.textContent).toBe("Show");
    expect(msg(1)!.querySelector(".tmsum")).toBeNull();
  });

  it("sends a refine with only the moved options", async () => {
    mount(withOptions());
    await openChat();
    msg(1)!.querySelector<HTMLElement>('[data-value="striped"]')!.click();
    await until(() => o!.thread.takes[0]!.options?.[0]?.value === "striped" && $("[data-moved]") !== null);
    expect(o!.canSend()).toBe(true);
    await o!.send();
    await until(() => fake.asks.length === 1);
    expect(fake.asks[0]?.message).toBe("Refine take 1. Bar fill: Striped.");
  });

  it("plans a new ask's takes in its chat at once, and fills each in where it is once it is noted", async () => {
    mount(undefined, 40);
    o!.setOpen(true);
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!);
    o!.textarea.value = "Make the budget easier to read";
    o!.textarea.dispatchEvent(new Event("input"));
    o!.setCount(2);
    await o!.send();
    const run = o!.askId;
    // The new ask is selected: its chat shows both planned takes at once, before any write.
    await until(() => msg(2, run) !== null, 5000);
    const first = msg(1, run)!;
    expect(first.querySelector(".tmstate")?.textContent).toBe("Being written");
    expect(msg(2, run)!.classList.contains("wait")).toBe(true);
    expect(msg(2, run)!.querySelector(".tmstate")?.textContent).toBe("Waits its turn");
    // The header counts the run's time.
    expect($("[data-head-time]")?.textContent).toMatch(/^\d+:\d\d$/);
    await until(() => msg(1, run)?.classList.contains("ready") === true, 5000);
    expect(o!.thread.running).not.toEqual([]);
    // The same message filled in.
    expect(msg(1, run)).toBe(first);
    expect(first.querySelector(".tmtitle")?.textContent).toBe(FAKE_CARDS[0]!.title);
    await until(() => o!.thread.running.length === 0, 5000);
    expect($("[data-head-time]")).toBeNull();
    expect(msg(2, run)?.classList.contains("ready")).toBe(true);
  });
});
