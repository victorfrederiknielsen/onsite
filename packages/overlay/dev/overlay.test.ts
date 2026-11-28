// @vitest-environment happy-dom
import type { TakeView, ThreadState, WsEventName, WsEvents } from "@onsite/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { httpClient } from "../src/client.ts";
import { Overlay } from "../src/overlay.ts";
import { css } from "../src/styles.ts";
import { BAR_TAKES, barTakes } from "../src/views.ts";
import { emptyState, FakeHot, FakeOnsite, fakeFetch, PAGE_STAMPS } from "./fake-server.ts";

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
  </main>`;

/** Every attribute of every app element, to prove the overlay sets none. */
const appAttributes = () =>
  [...document.body.querySelectorAll("*")].map((el) => [...el.attributes].map((a) => `${a.name}=${a.value}`).join(" "));

let o: Overlay | null = null;
let fake: FakeOnsite;
let hot: FakeHot;

function mount(initial?: ThreadState) {
  hot = new FakeHot();
  fake = new FakeOnsite(
    <E extends WsEventName>(event: E, data: WsEvents[E]) => queueMicrotask(() => hot.emit(event, data)),
    2,
    initial,
  );
  o = new Overlay({ client: httpClient({ fetch: fakeFetch(fake) }), hot, updateWait: 20 });
  return o;
}

const $ = (sel: string) => o!.shadow.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...o!.shadow.querySelectorAll<HTMLElement>(sel)];
const button = (text: string) => $$("button").find((b) => b.textContent?.trim() === text);

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = PAGE;
});
afterEach(() => {
  o?.destroy();
  o = null;
  fake.close();
});

describe("the overlay", () => {
  it("mounts one fixed host with a shadow root on html, and sets nothing on the app", async () => {
    const before = appAttributes();
    mount();
    expect(document.querySelectorAll("onsite-overlay")).toHaveLength(1);
    expect(o!.host.parentElement).toBe(document.documentElement);
    expect(o!.host.style.position).toBe("fixed");
    expect(o!.host.shadowRoot).not.toBeNull();
    expect($("[data-dock]")?.getAttribute("aria-label")).toContain("Open Onsite");
    o!.setOpen(true);
    o!.togglePin(document.querySelector("h1")!);
    await until(() => o!.thread.seq === 0 && $("[data-panel]") !== null);
    expect(appAttributes()).toEqual(before);
  });

  it("sends an ask with the page context, streams it, and shows the takes", async () => {
    mount();
    o!.setOpen(true);
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!);
    o!.textarea.value = "Make the budget easier to read";
    o!.textarea.dispatchEvent(new Event("input"));
    o!.setCount(2);
    await o!.send();
    const ask = fake.state.entries[0]!;
    expect(ask.text).toBe("Make the budget easier to read");
    expect(ask.selection?.[0]).toMatchObject({ src: PAGE_STAMPS.budget, comp: "ProjectCard", tag: "div" });
    await until(() => $("[data-live]")?.textContent?.includes("budget") === true);
    await until(() => o!.thread.running === "" && o!.thread.takes.length === 2);
    await until(() => $("[data-takebar]") !== null);
    const labels = $$("[data-takebar] button").map((b) => b.textContent);
    expect(labels).toEqual(["Original", "Take 1", "Take 2"]);
    expect(button("Keep")).toBeDefined();
    expect(button("Skip")).toBeDefined();
    expect($(".status")?.textContent).toContain("Takes 1 and 2");
    expect(o!.count).toBe(1);
  });

  it("shows the reply as text, with code spans and no HTML", async () => {
    const s = emptyState();
    s.entries = [
      { id: "r1", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Hi", steps: [] },
      {
        id: "r1",
        at: "2026-11-28T10:00:05Z",
        who: "agent",
        kind: "ask",
        text: 'Use `<Bar />` here. <img src=x onerror="alert(1)">',
      },
    ];
    mount(s);
    o!.setOpen(true);
    await until(() => $(".reply") !== null);
    expect($(".reply img")).toBeNull();
    expect($(".reply code")?.textContent).toBe("<Bar />");
    expect($(".reply")?.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("restores the reply so far after a reload", async () => {
    const s = emptyState();
    s.entries = [{ id: "r9", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Hi", steps: [] }];
    s.running = "r9";
    s.live = { run: "r9", text: "Half a reply" };
    mount(s);
    o!.setOpen(true);
    await until(() => $("[data-live]")?.textContent === "Half a reply");
  });

  it("flashes the marked elements after Vite's update", async () => {
    mount();
    await sleep(30); // The overlay attaches its listeners once the hot context resolves.
    hot.emit("onsite:flash", {
      take: "r1-1",
      path: "x",
      from: 1,
      to: 2,
      marks: { stamps: [PAGE_STAMPS.budget], selectors: [] },
    });
    hot.emit("vite:afterUpdate");
    await until(() => $$("[data-flash]").length === 1);
    expect($("[data-flash] .updated")?.textContent).toBe("updated");
  });

  it("outlines what the takes changed while Alt is held, and hides it on release", async () => {
    mount();
    await fake.routes["POST ask"]({ message: "x", count: 2, context: { selection: [], page: o!.thread as never } });
    await until(() => fake.state.running === "");
    await until(() => o!.thread.takes.length === 2);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
    await until(() => $$(".altlabel").length === 2);
    expect($$(".altlabel")[0]?.textContent).toContain("3 versions");
    $$(".altlabel")[0]!.click();
    expect($$(".page .menu button").map((b) => b.textContent)).toEqual([
      "Original",
      "Take 1 · a budget barShown",
      "Take 2 · a ring with the amount left",
    ]);
    const up = new KeyboardEvent("keyup", { key: "Alt", cancelable: true });
    window.dispatchEvent(up);
    // Alt alone would focus the browser's menu bar on Windows and Linux.
    expect(up.defaultPrevented).toBe(true);
    expect($$(".altlabel")).toHaveLength(0);
    expect($$(".page .menu")).toHaveLength(0);
  });

  it("opens and closes the panel on a double tap of Alt, and not on a hold, an Alt-click or slow taps", async () => {
    mount();
    const down = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
    const up = () => window.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt", cancelable: true }));
    const tap = () => {
      down();
      up();
    };
    expect(o!.open).toBe(false);
    tap();
    tap();
    expect(o!.open).toBe(true);
    tap();
    tap();
    expect(o!.open).toBe(false);
    // Two slow taps are not a double tap.
    tap();
    await sleep(450);
    tap();
    expect(o!.open).toBe(false);
    // A hold of Alt is not a tap.
    await sleep(450);
    down();
    await sleep(300);
    up();
    tap();
    expect(o!.open).toBe(false);
    // An Alt-click is not a tap.
    await sleep(450);
    tap();
    down();
    document
      .querySelector("h1")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }));
    up();
    expect(o!.pins).toHaveLength(1);
    o!.setOpen(false);
    tap();
    expect(o!.open).toBe(false);
  });

  it("pins a comment in comment mode, with the page context", async () => {
    mount();
    o!.setOpen(true);
    o!.setMode("comment");
    document.querySelector("h1")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(o!.commentTarget).toBe(document.querySelector("h1"));
    expect($(".composer .target")?.textContent).toBe("Comment on Projects · src/pages/Projects.tsx:14");
    o!.textarea.value = "Count only published projects.";
    o!.textarea.dispatchEvent(new Event("input"));
    await o!.addComment();
    const c = fake.state.comments[0]!;
    expect(c).toMatchObject({
      text: "Count only published projects.",
      stamp: { src: PAGE_STAMPS.title, comp: "Projects" },
    });
    await until(() => $$(".cpin").length === 1);
    expect($(".toast")?.textContent).toBe("Comment added · it starts no run");
  });

  it("pins the panel's scheme through prefs", async () => {
    mount();
    o!.setOpen(true);
    await until(() => $("[data-scheme-button]") !== null);
    $("[data-scheme-button]")!.click();
    await until(() => fake.prefs.scheme === "dark");
    expect(o!.host.dataset.scheme).toBe("dark");
  });
});

describe("the take bar", () => {
  const take = (no: number): TakeView => ({ id: `r${no}-1`, no, of: `r${no}`, state: "open", files: [] });

  it("shows up to three takes; past three, two takes and a menu of the rest", () => {
    const open = [1, 2, 3, 4, 5].map(take);
    expect(barTakes(open.slice(0, 3), "")).toEqual({ visible: open.slice(0, 3), folded: [] });
    expect(barTakes(open, "").visible.map((t) => t.no)).toEqual([4, 5]);
    expect(barTakes(open, "").folded.map((t) => t.no)).toEqual([1, 2, 3]);
    // The shown take always stays in view.
    expect(barTakes(open, "r1-1").visible.map((t) => t.no)).toEqual([1, 5]);
  });

  it("draws one row that does not wrap", async () => {
    const s = emptyState();
    s.takes = [1, 2, 3, 4, 5].map(take);
    s.shown = "r5-1";
    mount(s);
    o!.setOpen(true);
    await until(() => $("[data-takebar]") !== null);
    const buttons = $$("[data-takebar] button");
    // Original, two takes and the "+3" menu button: the width of three takes.
    expect(buttons).toHaveLength(BAR_TAKES + 1);
    expect(buttons.at(-1)?.textContent).toBe("+3");
    expect(css).toMatch(/\.takebar \.seg button \{ flex: 1 0 auto;/);
    expect(css).toMatch(/\.takebar \{[^}]*flex-wrap: nowrap/);
    expect(css).toMatch(/\.seg \{[^}]*flex-wrap: nowrap/);
  });
});
