// @vitest-environment happy-dom
import type { ChangeId, ThreadState, WsEventName, WsEvents } from "@onsite/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { httpClient } from "../src/client.ts";
import { cornerDashes } from "../src/corners.ts";
import { PANEL_H } from "../src/dock.ts";
import { altKey, twins } from "../src/dom.ts";
import { Overlay } from "../src/overlay.ts";
import { css, MOTION, reducedCss } from "../src/styles.ts";
import { emptyState, FAKE_NOTES, FakeHot, FakeOnsite, fakeFetch, PAGE_STAMPS } from "./fake-server.ts";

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

/** Mounts the overlay on the fake server. `pace` is the time of each scripted step of a run, in milliseconds. */
/** Mounts the overlay on a fake server. `runsAtOnce` sets the fake's prefs before the overlay reads them. */
function mount(initial?: ThreadState, pace = 2, opts: { toastMs?: number; runsAtOnce?: number } = {}) {
  hot = new FakeHot();
  fake = new FakeOnsite(
    <E extends WsEventName>(event: E, data: WsEvents[E]) => queueMicrotask(() => hot.emit(event, data)),
    pace,
    initial,
  );
  const { runsAtOnce, ...rest } = opts;
  if (runsAtOnce !== undefined) fake.prefs = { ...fake.prefs, runsAtOnce };
  o = new Overlay({ client: httpClient({ fetch: fakeFetch(fake) }), hot, updateWait: 20, ...rest });
  return o;
}

const $ = (sel: string) => o!.shadow.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...o!.shadow.querySelectorAll<HTMLElement>(sel)];
/** True when a composer button cannot act now. It is aria-disabled, so it keeps the focus and its tooltip. */
const off = (sel: string) => $(sel)?.getAttribute("aria-disabled") === "true";
/** A composer icon button's name: its aria-label. */
const named = (sel: string) => $(sel)?.getAttribute("aria-label");
/** The second line of a composer button's tooltip: what it acts on, or why it cannot act now. */
const more = (sel: string) => $(sel)?.dataset.tipMore ?? "";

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
  it("mounts one host with a shadow root on html, at the document's corner, and sets nothing on the app", async () => {
    const before = appAttributes();
    mount();
    expect(document.querySelectorAll("onsite-overlay")).toHaveLength(1);
    expect(o!.host.parentElement).toBe(document.documentElement);
    // Absolute, not fixed: the page layer in it scrolls with the page.
    expect(o!.host.style.position).toBe("absolute");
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
    await until(() => o!.thread.running.length === 0 && o!.thread.takes.length === 2);
    // The new ask is selected: the panel shows its chat, named by its title, and the page its card.
    expect(fake.asks[0]?.title).toBe("ProjectCard");
    expect(o!.askId).toBe(ask.id);
    expect($(".head h2")?.textContent).toBe("ProjectCard");
    await until(() => $("[data-takebar] [data-take-tab]") !== null);
    // Each ask numbers its takes from 1; Original is a toggle apart from them.
    expect($$("[data-takebar] [data-take-tab]").map((b) => b.textContent)).toEqual(["1", "2"]);
    expect($("[data-takebar] [data-original]")).not.toBeNull();
    expect($("[data-takebar] [data-keep]")?.getAttribute("aria-label")).toBe("Keep take 1");
    expect($("[data-takebar] [data-skip]")?.getAttribute("aria-label")).toBe("Skip take 1");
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
    o!.setAsk("r1");
    o!.setOpen(true);
    await until(() => $(".reply") !== null);
    expect($(".reply img")).toBeNull();
    expect($(".reply code")?.textContent).toBe("<Bar />");
    expect($(".reply")?.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("shows **bold** as bold, as text nodes, with code inside and no HTML", async () => {
    const s = emptyState();
    s.entries = [
      { id: "r1", at: "2026-11-28T10:00:00Z", who: "person", kind: "takes", text: "Hi", steps: [] },
      {
        id: "r1",
        at: "2026-11-28T10:00:05Z",
        who: "agent",
        kind: "takes",
        text: [
          '**Take 2: Direct remaining focus** — Shows remaining budget ($10,500) as the primary number with "left" label.',
          "**Uses `<Ring />` <b>here</b>** and `a**b**c` stays code. 2 ** 3 stays text.",
        ].join("\n"),
      },
    ];
    mount(s);
    o!.setAsk("r1");
    o!.setOpen(true);
    await until(() => $(".reply") !== null);
    const strong = $$(".reply strong");
    expect(strong.map((b) => b.textContent)).toEqual(["Take 2: Direct remaining focus", "Uses <Ring /> <b>here</b>"]);
    expect(strong[1]!.querySelector("code")?.textContent).toBe("<Ring />");
    expect($(".reply b")).toBeNull();
    expect($$(".reply code").map((c) => c.textContent)).toEqual(["<Ring />", "a**b**c"]);
    expect($(".reply")?.textContent).not.toContain("**Take");
    expect($(".reply")?.textContent).toContain("2 ** 3 stays text.");
  });

  it("restores the reply so far after a reload", async () => {
    const s = emptyState();
    s.entries = [{ id: "r9", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Hi", steps: [] }];
    s.running = ["r9"];
    s.live = [{ run: "r9", text: "Half a reply" }];
    mount(s);
    o!.setAsk("r9");
    o!.setOpen(true);
    await until(() => $("[data-live]")?.textContent === "Half a reply");
  });

  it("streams the reply in the final reply's paragraphs and lines, and keeps it one element when the run ends", async () => {
    const s = emptyState();
    s.entries = [{ id: "r9", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Hi", steps: [] }];
    s.running = ["r9"];
    s.live = [{ run: "r9", text: "First paragraph." }];
    mount(s);
    o!.setAsk("r9");
    o!.setOpen(true);
    await until(() => $("[data-live] p") !== null);
    const reply = $("[data-live]")!;
    const first = reply.querySelector("p")!.firstChild;
    const full = "First paragraph.\n\n- item one\n- item two\n\nLast `code`.";
    hot.emit("onsite:text", { run: "r9", text: full.slice(0, 30) });
    hot.emit("onsite:text", { run: "r9", text: full });
    await until(() => reply.querySelectorAll("p").length === 3);
    const paras = () => [...reply.querySelectorAll("p")].map((p) => p.textContent);
    expect(paras()).toEqual(["First paragraph.", "- item one\n- item two", "Last code."]);
    expect(reply.querySelector("p code")?.textContent).toBe("code");
    // One caret, at the end of the last paragraph.
    expect($$(".caret")).toHaveLength(1);
    expect(reply.querySelector("p:last-child > .caret:last-child")).not.toBeNull();
    // The run ends with the same text: the reply, its paragraphs and their text stay.
    const next = structuredClone(s);
    next.running = [];
    delete next.live;
    next.seq += 1;
    next.entries.push({ id: "r9", at: "2026-11-28T10:00:05Z", who: "agent", kind: "ask", text: full });
    hot.emit("onsite:state", next);
    await until(() => $("[data-live]") === null);
    expect($(".turn .reply")).toBe(reply);
    expect(reply.querySelector("p")!.firstChild).toBe(first);
    expect(paras()).toEqual(["First paragraph.", "- item one\n- item two", "Last code."]);
    expect($(".caret")).toBeNull();
  });

  it("keeps the run's one step line steady between two live steps, in the chat and on the label", async () => {
    const s = emptyState();
    s.entries = [
      {
        id: "r9",
        at: "2026-11-28T10:00:00Z",
        who: "person",
        kind: "ask",
        text: "Hi",
        selection: [{ src: PAGE_STAMPS.title }],
        steps: [{ tool: "src_read", path: "src/Old.tsx" }],
      },
    ];
    s.running = ["r9"];
    mount(s);
    o!.setAsk("r9");
    o!.setOpen(true);
    await sleep(30); // The overlay attaches its listeners once the hot context resolves.
    // Before the first live step, the line reads the log.
    await until(() => $("[data-now]")?.textContent === "Reading Old.tsx");
    const line = $("[data-now]")!;
    const spin = line.querySelector(".spin")!;
    const words = line.querySelector("span:not(.spin)")!.firstChild!;
    const since = new Date().toISOString();
    const step = (path: string) => ({ type: "tool" as const, tool: "src_read" as const, path, since });
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(line.textContent ?? ""));
    watch.observe(line, { subtree: true, characterData: true, childList: true });
    hot.emit("onsite:text", { run: "r9", text: "", step: step("src/A.tsx") });
    await until(() => line.textContent === "Reading A.tsx", 2000);
    // The tool call ends, and its step lands in the log: no live step now. The live words stay.
    const next = structuredClone(s);
    next.seq += 1;
    next.entries[0]!.steps!.push({ tool: "src_read", path: "src/A.tsx" });
    hot.emit("onsite:state", next);
    hot.emit("onsite:text", { run: "r9", text: "" });
    await sleep(700);
    expect(line.textContent).toBe("Reading A.tsx");
    expect($(`[data-flabel="r9"]`)?.title).toContain("working: Reading A.tsx");
    hot.emit("onsite:text", { run: "r9", text: "", step: step("src/B.tsx") });
    await until(() => line.textContent === "Reading B.tsx", 2000);
    await until(() => ($(`[data-flabel="r9"]`)?.title ?? "").includes("working: Reading B.tsx"));
    watch.disconnect();
    // The line never showed the logged step, and it is the same line, spinner and text node.
    expect([...new Set(seen)]).toEqual(["Reading A.tsx", "Reading B.tsx"]);
    expect($("[data-now]")).toBe(line);
    expect(line.querySelector(".spin")).toBe(spin);
    expect(line.querySelector("span:not(.spin)")!.firstChild).toBe(words);
    expect($$(".panel .spin")).toHaveLength(1);
  });

  it("keeps each phrase of the step line for at least 600 ms", async () => {
    const s = emptyState();
    s.entries = [{ id: "r9", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Hi", steps: [] }];
    s.running = ["r9"];
    mount(s);
    o!.setAsk("r9");
    o!.setOpen(true);
    await sleep(30);
    await until(() => $("[data-now]") !== null);
    const since = new Date().toISOString();
    const step = (path: string) => ({ type: "tool" as const, tool: "src_read" as const, path, since });
    // "Working…" shows from the run's start. Let it stay its while, so the first step shows at once.
    await sleep(650);
    // When each phrase came, as the line changed: the test may notice a change later on a busy machine.
    const line = $("[data-now]")!;
    const came = new Map<string, number>();
    const watch = new MutationObserver(() => {
      if (!came.has(line.textContent ?? "")) came.set(line.textContent ?? "", Date.now());
    });
    watch.observe(line, { subtree: true, characterData: true, childList: true });
    hot.emit("onsite:text", { run: "r9", text: "", step: step("src/A.tsx") });
    await until(() => line.textContent === "Reading A.tsx");
    await sleep(100);
    hot.emit("onsite:text", { run: "r9", text: "", step: step("src/B.tsx") });
    await sleep(300);
    expect(line.textContent).toBe("Reading A.tsx");
    await until(() => line.textContent === "Reading B.tsx", 2000);
    watch.disconnect();
    expect(came.get("Reading B.tsx")! - came.get("Reading A.tsx")!).toBeGreaterThanOrEqual(590);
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
    await until(() => fake.state.running.length === 0);
    await until(() => o!.thread.takes.length === 2);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
    // One ask, one label, though its two takes changed different elements.
    await until(() => $$(".altlabel").length === 1);
    await sleep(20);
    expect($$(".altlabel")).toHaveLength(1);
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

  it("has no Comment mode: no button in the header, and the C key does nothing", () => {
    mount();
    o!.setOpen(true);
    expect($$("[data-head] .ib[aria-pressed]").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Hide Onsite",
      "Select",
      "Changes",
    ]);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true }));
    expect(o!.mode).toBe("idle");
  });

  it("pins the panel's text as a comment on the selected element, with the page context; the panel stays", async () => {
    mount();
    o!.setOpen(true);
    o!.togglePin(document.querySelector("h1")!);
    const PIN = "[data-panel] [data-pin-comment]";
    const pin = () => $(PIN) as HTMLButtonElement;
    // In the panel, an icon and a short label, named by its aria-label and its tooltip.
    expect(pin().textContent).toBe("Comment");
    expect(named(PIN)).toBe("Pin as comment");
    expect(pin().dataset.tip).toBe("Pin as comment");
    expect(pin().querySelector("svg")).not.toBeNull();
    expect(pin().classList.contains("ib")).toBe(true);
    // It needs text: a click before that does nothing.
    expect(off(PIN)).toBe(true);
    pin().click();
    expect(fake.state.comments).toHaveLength(0);
    o!.textarea.value = "Count only published projects.";
    o!.textarea.dispatchEvent(new Event("input"));
    expect(off(PIN)).toBe(false);
    expect(more(PIN)).toContain("Pins on Projects");
    // Pin as comment sits right of Takes, in the toolbar under the text; Send is at the toolbar's other end.
    const acts = [...$("[data-panel] .ptools")!.children];
    expect(acts.indexOf(pin())).toBe(acts.indexOf($("[data-panel] [data-takes]")!) + 1);
    expect(acts.at(-1)).toBe($("[data-panel] [data-send]"));
    pin().click();
    await until(() => fake.state.comments.length === 1 && !o!.busy);
    expect(fake.state.comments[0]).toMatchObject({
      text: "Count only published projects.",
      stamp: { src: PAGE_STAMPS.title, comp: "Projects" },
    });
    // No run starts; the text and the selection clear; the panel stays open.
    expect(fake.state.entries).toHaveLength(0);
    expect(o!.textarea.value).toBe("");
    expect(o!.pins).toHaveLength(0);
    expect(o!.open).toBe(true);
    await until(() => $$(".cpin").length === 1);
    expect($(".toast")?.textContent).toBe("Comment 1 pinned · it starts no run");
  });

  it("pins on the first selected element when there are more, and says which", async () => {
    mount();
    o!.setOpen(true);
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.card}"]`)!);
    o!.togglePin(document.querySelector("h1")!);
    o!.textarea.value = "Too loud";
    o!.textarea.dispatchEvent(new Event("input"));
    expect(more("[data-pin-comment]")).toBe("Pins on ProjectCard, the first selected element. It starts no run.");
    await o!.pinComment();
    expect(fake.state.comments.map((c) => c.stamp.src)).toEqual([PAGE_STAMPS.card]);
  });

  const mac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const keys = (sel: string) => $(sel)?.dataset.tipKeys;

  it("has no hint line: the tooltips name the shortcuts", () => {
    mount();
    o!.setOpen(true);
    expect($(".composer .hint")).toBeNull();
    expect($(".composer")?.textContent).not.toMatch(/send|↵/);
    expect(named("[data-send]")).toBe("Send");
    expect(keys("[data-send]")).toBe(mac() ? "⌘ ↵" : "Ctrl ↵");
    expect(keys("[data-pin-comment]")).toBe(mac() ? "⌥ ↵" : "Alt ↵");
    expect($("[data-pin-comment]")?.getAttribute("aria-keyshortcuts")).toBe("Alt+Enter");
    // Every icon button has a name and a tooltip.
    for (const b of $$(".composer .ib")) {
      expect(b.getAttribute("aria-label")).toBeTruthy();
      expect(b.dataset.tip).toBe(b.getAttribute("aria-label"));
    }
  });

  it("shows Stop and Queue while a run works, with the shortcut in Queue's tooltip", async () => {
    const s = emptyState();
    s.entries = [{ id: "r1", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Long" }];
    s.running = ["r1"];
    mount(s, 2, { runsAtOnce: 1 });
    o!.setOpen(true);
    await until(() => named("[data-send]") === "Queue");
    expect(named("[data-stop]")).toBe("Stop");
    expect(keys("[data-send]")).toBe(mac() ? "⌘ ↵" : "Ctrl ↵");
    expect(more("[data-send]")).toBe("Waits its turn: it starts when the run before it ends");
    // The order: Takes, Pin as comment, Stop, Queue.
    expect($$("[data-panel] .ptools > button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Takes to make: 1",
      "Pin as comment",
      "Stop",
      "Queue",
    ]);
  });

  it("shows the composer's tooltip on hover and on keyboard focus, and points the button at it", async () => {
    mount();
    o!.setOpen(true);
    o!.togglePin(document.querySelector("h1")!);
    // A render puts new buttons in place, so always look the button up again.
    const pin = () => $("[data-pin-comment]")!;
    const tip = $("[data-icontip]")!;
    const pointer = (type: string) =>
      pin().dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse" }));
    expect(tip.hidden).toBe(true);
    pointer("pointerover");
    await until(() => !tip.hidden);
    expect(tip.getAttribute("role")).toBe("tooltip");
    expect(tip.textContent).toContain("Pin as comment");
    expect(tip.textContent).toContain("Pins on Projects");
    expect([...tip.querySelectorAll("kbd")].map((k) => k.textContent)).toEqual(mac() ? ["⌥", "↵"] : ["Alt", "↵"]);
    expect(pin().getAttribute("aria-describedby")).toBe(tip.id);
    pointer("pointerout");
    expect(tip.hidden).toBe(true);
    expect(pin().getAttribute("aria-describedby")).toBeNull();
    // After a render the tooltip stays, on the new button.
    pointer("pointerover");
    await until(() => !tip.hidden);
    o!.render();
    expect(tip.hidden).toBe(false);
    expect(pin().getAttribute("aria-describedby")).toBe(tip.id);
    pointer("pointerout");
    expect(tip.hidden).toBe(true);
    // Keyboard focus shows it at once, and the button keeps the focus through a render.
    const send = $("[data-send]")!;
    vi.spyOn(send, "matches").mockReturnValue(true);
    send.focus();
    expect(tip.hidden).toBe(false);
    expect(tip.textContent).toContain("Send");
    o!.render();
    expect(o!.shadow.activeElement?.hasAttribute("data-send")).toBe(true);
  });

  it("steps the takes 1, 2, 3, 1 on one button with a count badge", () => {
    mount();
    o!.setOpen(true);
    const takes = () => $("[data-panel] [data-takes]")!;
    expect(takes().querySelector(".tbadge")?.textContent).toBe("×1");
    expect(named("[data-takes]")).toBe("Takes to make: 1");
    takes().click();
    expect(o!.count).toBe(2);
    expect(takes().dataset.n).toBe("2");
    expect(takes().querySelector(".tbadge")?.textContent).toBe("×2");
    expect(takes().classList.contains("bump")).toBe(true);
    takes().click();
    expect(o!.count).toBe(3);
    takes().click();
    expect(o!.count).toBe(1);
    expect(more("[data-takes]")).toBe("Click for 2");
  });

  it("pins while a run works: a comment starts no run and never queues", async () => {
    const s = emptyState();
    s.entries = [{ id: "r1", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Long" }];
    s.running = ["r1"];
    mount(s, 2, { runsAtOnce: 1 });
    o!.setOpen(true);
    await until(() => named("[data-send]") === "Queue");
    o!.togglePin(document.querySelector("h1")!);
    o!.textarea.value = "Later";
    o!.textarea.dispatchEvent(new Event("input"));
    expect(off("[data-pin-comment]")).toBe(false);
    $("[data-pin-comment]")!.click();
    await until(() => fake.state.comments.length === 1 && !o!.busy);
    expect(fake.state.queue ?? []).toHaveLength(0);
    expect(fake.state.running).toEqual(["r1"]);
  });

  it("says to choose an element when ⌥↵ comes with no selection", () => {
    mount();
    o!.setOpen(true);
    o!.textarea.value = "A note";
    o!.textarea.dispatchEvent(new Event("input"));
    expect(off("[data-pin-comment]")).toBe(true);
    expect(more("[data-pin-comment]")).toBe("Choose an element to pin a comment on it");
    o!.textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true }));
    expect($(".toast")?.textContent).toContain("Choose an element first");
    expect(o!.textarea.value).toBe("A note");
  });
});

describe("the quiet panel", () => {
  const head = () => $("[data-head]")!;

  it("has one header row: the title, the empty space, Hide Onsite, Select, Changes, the menu and close; no tabs, logo or scheme", async () => {
    mount();
    o!.setOpen(true);
    await until(() => $("[data-panel]") !== null);
    const kids = [...head().children].map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(kids).toEqual([
      "AsksNo asks yet",
      "Move Onsite: drag to move, or press Shift and an arrow key",
      "Hide Onsite",
      "Select",
      "Changes",
      "Onsite menu: changes, export, skills, presets, settings",
      "Close Onsite",
    ]);
    expect($("[role=tablist]")).toBeNull();
    expect($("[role=tab]")).toBeNull();
    expect($("[data-scheme-button]")).toBeNull();
    expect($(".modes")).toBeNull();
    // No logo: the mark's dot is the only thing in the mark colour.
    expect(head().innerHTML).not.toContain("--os-mark");
    // Each button shows only its icon; the tooltip gives the name and the keys.
    for (const b of head().querySelectorAll("button")) expect(b.textContent).toBe("");
    const alt = altKey();
    expect($("[data-select]")?.dataset.tip).toBe("Select");
    expect($("[data-select]")?.dataset.tipKeys).toBe(alt);
    expect($("[data-changes]")?.dataset.tip).toBe("Changes · hold");
    expect($("[data-changes]")?.dataset.tipKeys).toBe(alt);
  });

  it("keeps the pressed state of Select and Changes", async () => {
    mount();
    o!.setOpen(true);
    expect($("[data-select]")?.getAttribute("aria-pressed")).toBe("false");
    $("[data-select]")!.click();
    expect(o!.mode).toBe("select");
    expect($("[data-select]")?.getAttribute("aria-pressed")).toBe("true");
    expect(o!.textarea.placeholder).toBe("Click elements to mention them");
    $("[data-select]")!.click();
    expect(o!.mode).toBe("idle");
    $("[data-changes]")!.click();
    expect(o!.alt).toBe("pinned");
    expect($("[data-changes]")?.getAttribute("aria-pressed")).toBe("true");
    $("[data-changes]")!.click();
    expect(o!.alt).toBe("off");
  });

  it("opens Changes and Export over the thread, and goes back by the arrow or Escape", async () => {
    mount();
    o!.setOpen(true);
    expect($("[data-vhead]")).toBeNull();
    expect($("#os-view [role=log], #os-view .empty")).not.toBeNull();
    o!.setTab("changes");
    expect($("[data-vhead] h2")?.textContent).toBe("Changes");
    expect($("#os-view")?.getAttribute("aria-label")).toBe("Changes");
    $("[data-vhead] [data-back]")!.click();
    expect(o!.tab).toBe("thread");
    expect($("[data-vhead]")).toBeNull();
    o!.setTab("export");
    expect($("[data-vhead] h2")?.textContent).toBe("Export");
    // Escape goes back to the thread first; the next one closes the panel.
    o!.textarea.focus();
    const esc = () =>
      o!.textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    esc();
    expect(o!.tab).toBe("thread");
    expect(o!.open).toBe(true);
    esc();
    expect(o!.open).toBe(false);
    // The focus goes to the dock, not to the page, so Enter opens the panel again.
    expect(o!.shadow.activeElement).toBe($("[data-dock]"));
  });

  it("shows no file chip under the person's message: the frame on the page shows the element", async () => {
    const s = emptyState();
    const at = "2026-12-01T10:00:00Z";
    s.entries = [
      {
        id: "r1",
        at,
        who: "person",
        kind: "ask",
        text: "Bigger heading",
        selection: [{ src: PAGE_STAMPS.title, comp: "Projects" }],
      },
      { id: "r1", at, who: "agent", kind: "ask", text: "Done.", takes: [1] },
    ];
    s.takes = [{ id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [] }];
    s.shown = "r1-1";
    mount(s);
    o!.setAsk("r1");
    o!.setOpen(true);
    await until(() => $(".ask") !== null && o!.thread.shown === "r1-1");
    expect($(".ask")!.textContent).toBe("Bigger heading");
    expect($(".ask .chips")).toBeNull();
    // Short composer hints: at most four words.
    expect(o!.textarea.placeholder).toBe("Refine take 1");
  });

  it("pins the scheme in Settings only", async () => {
    mount();
    o!.setOpen(true);
    await until(() => $("[data-panel]") !== null);
    expect($("[data-panel]")!.textContent).not.toMatch(/Auto|Dark|Light/);
    await o!.setScheme("dark");
    await until(() => fake.prefs.scheme === "dark");
    expect(o!.host.dataset.scheme).toBe("dark");
  });
});

describe("the dock's place", () => {
  const dock = () => $("[data-dock]")!;
  const pointer = (el: Element, type: string, x: number, y: number) =>
    el.dispatchEvent(
      new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 7, pointerType: "mouse", bubbles: true }),
    );
  const shiftArrow = (key: string) =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey: true, bubbles: true, cancelable: true }));
  /** Rects from the inline styles the overlay sets, as a browser would lay them out. */
  const fakeLayout = () =>
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const s = this.style;
      const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(s.transform);
      const w = Number.parseFloat(s.width) || 48;
      const ht = 48;
      const top = s.top ? Number.parseFloat(s.top) : innerHeight - Number.parseFloat(s.bottom || "0") - ht;
      return new DOMRect(Number.parseFloat(s.left || "0") + Number(m?.[1] ?? 0), top + Number(m?.[2] ?? 0), w, ht);
    });

  afterEach(() => vi.restoreAllMocks());

  it("starts at bottom-right, and reads the saved anchor from prefs", async () => {
    mount();
    expect(o!.anchor).toBe("bottom-right");
    expect(dock().style.left).toBe(`${innerWidth - 24 - 48}px`);
    o!.destroy();
    fake.close();
    hot = new FakeHot();
    fake = new FakeOnsite(() => {}, 2);
    fake.prefs = { scheme: "auto", dock: "top-left" };
    o = new Overlay({ client: httpClient({ fetch: fakeFetch(fake) }), hot, updateWait: 20 });
    await until(() => o!.anchor === "top-left");
    expect(dock().style.left).toBe("24px");
    expect(dock().style.top).toBe("24px");
  });

  it("treats a move under 4 px as a click: the panel opens", async () => {
    mount();
    pointer(dock(), "pointerdown", 970, 720);
    pointer(dock(), "pointermove", 972, 722);
    pointer(dock(), "pointerup", 972, 722);
    dock().click();
    expect(o!.open).toBe(true);
    expect(o!.anchor).toBe("bottom-right");
    await sleep(20);
    expect(fake.prefs.dock).toBeUndefined();
  });

  it("snaps a drag to the nearest anchor, saves it through prefs with the scheme, and opens nothing", async () => {
    mount();
    await sleep(20);
    fake.prefs = { scheme: "dark" };
    o!.pref = "dark";
    const d = dock();
    pointer(d, "pointerdown", 970, 720);
    pointer(d, "pointermove", 600, 400);
    // While it drags, the dock follows the pointer and a hint shows the anchor it will snap to.
    expect(o!.mover.style.transform).toBe("translate(-370px, -320px)");
    pointer(d, "pointermove", 40, 30);
    expect($("[data-snaphint]")!.hidden).toBe(false);
    expect($("[data-snaphint]")!.style.left).toBe("24px");
    pointer(d, "pointerup", 40, 30);
    d.click();
    expect(o!.open).toBe(false);
    expect(o!.anchor).toBe("top-left");
    expect(o!.mover.style.transform).toBe("");
    expect($("[data-snaphint]")!.hidden).toBe(true);
    await until(() => fake.prefs.dock === "top-left");
    expect(fake.prefs).toEqual({ scheme: "dark", dock: "top-left" });
    // The panel opens from the new anchor: downward, aligned left.
    o!.setOpen(true);
    const panel = $("[data-panel]")!;
    expect(panel.style.top).toBe(`${24 + 48 + 12}px`);
    expect(panel.style.left).toBe("24px");
  });

  it("drags the panel by its header's empty space, but not by its buttons", async () => {
    mount();
    o!.setOpen(true);
    pointer($("[data-head] [data-select]")!, "pointerdown", 900, 300);
    expect(o!.drag).toBeNull();
    pointer($("[data-head] [data-menu-button]")!, "pointerdown", 900, 300);
    expect(o!.drag).toBeNull();
    // The grip is the empty space between the icons.
    const grip = $("[data-grip]")!;
    pointer(grip, "pointerdown", 900, 300);
    expect(o!.drag).not.toBeNull();
    pointer(grip, "pointerup", 900, 300);
    const head = $("[data-head]")!;
    pointer(head, "pointerdown", 900, 300);
    pointer(head, "pointermove", 100, 760);
    pointer(head, "pointerup", 100, 760);
    expect(o!.anchor).toBe("bottom-left");
    expect(o!.open).toBe(true);
    await until(() => fake.prefs.dock === "bottom-left");
  });

  it("moves to the neighbouring anchor with Shift and an arrow key, from the dock or the header", async () => {
    mount();
    dock().focus();
    shiftArrow("ArrowLeft");
    expect(o!.anchor).toBe("bottom-center");
    shiftArrow("ArrowUp");
    expect(o!.anchor).toBe("top-center");
    await until(() => fake.prefs.dock === "top-center");
    o!.setOpen(true);
    await sleep(0);
    $("[data-grip]")!.focus();
    shiftArrow("ArrowRight");
    expect(o!.anchor).toBe("top-right");
    // Not from the composer: there Shift and an arrow key select text.
    o!.textarea.focus();
    shiftArrow("ArrowDown");
    expect(o!.anchor).toBe("top-right");
  });

  it("glides with a transform transition, and jumps with no transition under reduced motion", () => {
    fakeLayout();
    mount();
    dock().focus();
    shiftArrow("ArrowLeft");
    expect(dock().classList.contains("snapping")).toBe(true);
    expect(css).toMatch(/\.snapping \{ transition: transform 240ms cubic-bezier\(\.2,\.8,\.2,1\)/);
    o!.destroy();
    fake.close();
    sessionStorage.clear();
    vi.spyOn(window, "matchMedia").mockImplementation(
      (q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} }) as never,
    );
    mount();
    dock().focus();
    shiftArrow("ArrowLeft");
    expect(o!.anchor).toBe("bottom-center");
    expect(dock().classList.contains("snapping")).toBe(false);
    expect(dock().style.transform).toBe("");
    expect(dock().style.transition).toBe("");
  });
});

describe("the dock's tooltip", () => {
  const tip = () => $("[data-tip]")!;

  it("shows on focus with the shortcuts, and hides on Escape and when the panel opens", () => {
    mount();
    const dock = $("[data-dock]")!;
    expect(dock.getAttribute("title")).toBeNull();
    expect(dock.getAttribute("aria-label")).toContain("drag to move");
    expect(dock.getAttribute("aria-describedby")).toBe(tip().id);
    expect(tip().hidden).toBe(true);
    dock.focus();
    expect(tip().hidden).toBe(false);
    expect(tip().querySelector(".brand")?.textContent).toBe("onsite");
    expect(tip().querySelector(".brand svg")).not.toBeNull();
    expect([...tip().querySelectorAll("dt")].map((d) => d.textContent)).toEqual([
      "Open",
      "Select",
      "Changes",
      "Comment",
      "Menu",
      "Move",
      "Hide Onsite",
    ]);
    const keys = [...tip().querySelectorAll("dd")].map((d) => [...d.querySelectorAll("kbd")].map((k) => k.textContent));
    const alt = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌥" : "Alt";
    expect(keys).toEqual([[alt], [alt], [alt], [alt, "↵"], [], ["⇧", "arrows"], [alt, "H"]]);
    expect(tip().querySelectorAll("dd")[3]?.textContent).toContain("type, then");
    expect(tip().querySelectorAll("dd")[1]?.querySelector("svg")).not.toBeNull();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(tip().hidden).toBe(true);
    dock.blur();
    dock.focus();
    expect(tip().hidden).toBe(false);
    const el = tip();
    o!.setOpen(true);
    expect(el.hidden).toBe(true);
    expect(el.isConnected).toBe(false);
  });

  it("shows after a short rest of the pointer, and hides when the pointer leaves", async () => {
    mount();
    const dock = $("[data-dock]")!;
    dock.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
    expect(tip().hidden).toBe(true);
    await sleep(450);
    expect(tip().hidden).toBe(false);
    dock.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
    expect(tip().hidden).toBe(true);
  });
});

describe("the panel stays at its corner", () => {
  it("stays at the saved anchor when a selected element is under it, and when it opens", async () => {
    mount();
    await sleep(20);
    // The save button sits at the bottom right, under the dock.
    const el = document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;
    el.getBoundingClientRect = () => new DOMRect(innerWidth - 200, innerHeight - 60, 180, 40);
    o!.togglePin(el);
    o!.setOpen(true);
    expect(o!.anchor).toBe("bottom-right");
    window.dispatchEvent(new Event("resize"));
    await sleep(250);
    expect(o!.anchor).toBe("bottom-right");
    expect($("[data-dock]")!.classList.contains("snapping")).toBe(false);
  });
});

describe("the open panel keeps its header in place", () => {
  /** The panel's place: one height, and its top and bottom edges as the overlay sets them. */
  const box = () => {
    const s = $("[data-panel]")!.style;
    return { height: s.height, top: s.top, bottom: s.bottom };
  };

  it("keeps one height while a run adds lines, and when the view changes", async () => {
    mount();
    o!.setOpen(true);
    const panel = $("[data-panel]");
    const head = $("[data-head]");
    const first = box();
    // A bottom anchor: the panel's bottom edge and its height are set, so its top edge stays.
    expect(first).toEqual({ height: `${PANEL_H}px`, top: "", bottom: `${24 + 48 + 12}px` });
    o!.textarea.value = "Make the budget easier to read";
    o!.textarea.dispatchEvent(new Event("input"));
    await o!.send();
    await until(() => $("[data-live]") !== null);
    expect(box()).toEqual(first);
    await until(() => o!.thread.running.length === 0 && $(".status") !== null);
    expect(box()).toEqual(first);
    for (const tab of ["changes", "export", "thread"] as const) {
      o!.setTab(tab);
      expect(box(), tab).toEqual(first);
    }
    // The same panel and header throughout: nothing opened again.
    expect($("[data-panel]")).toBe(panel);
    expect($("[data-head]")).toBe(head);
    // The body takes the room the other rows leave, and scrolls; the panel sets no height of its own on it.
    expect($(".panel .body")!.style.maxHeight).toBe("");
    expect(css).toMatch(/\.panel > \.body \{[^}]*flex: 1 1 0; min-height: 0; overflow-y: auto;/);
    expect(css).not.toMatch(/\.body \{[^}]*max-height/);
  });

  it("has the same height at a top anchor, and less in a short window", async () => {
    mount();
    o!.moveDock("top-left");
    o!.setOpen(true);
    expect(box()).toEqual({ height: `${PANEL_H}px`, top: `${24 + 48 + 12}px`, bottom: "" });
    const h = innerHeight;
    Object.defineProperty(window, "innerHeight", { value: 500, configurable: true });
    try {
      window.dispatchEvent(new Event("resize"));
      expect(box().height).toBe(`${500 - 24 - 48 - 12 - 24}px`);
    } finally {
      Object.defineProperty(window, "innerHeight", { value: h, configurable: true });
    }
  });
});

describe("the take bar", () => {
  const at = "2026-11-28T10:00:00Z";
  /** Two asks: r1 with takes 1 and 2, r2 with take 1. Each ask numbers its takes from 1. */
  const twoAsks = (): ThreadState => {
    const s = emptyState();
    s.entries = [
      {
        id: "r1",
        at,
        who: "person",
        kind: "takes",
        text: "Two ideas for the budget",
        selection: [{ src: PAGE_STAMPS.budget, comp: "ProjectCard" }],
      },
      { id: "r1", at, who: "agent", kind: "takes", text: "Done.", takes: [1, 2] },
      { id: "r2", at, who: "person", kind: "ask", text: "Bigger heading", selection: [{ src: PAGE_STAMPS.title }] },
      { id: "r2", at, who: "agent", kind: "ask", text: "Done.", takes: [1] },
    ];
    s.takes = [
      { id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [], note: "One." },
      { id: "r1-2", no: 2, of: "r1", version: 1, line: "r1-2", state: "open", files: [], note: "Two." },
      { id: "r2-1", no: 1, of: "r2", version: 1, line: "r2-1", state: "open", files: [], note: "Three." },
    ];
    s.shown = "r1-2";
    s.showing = ["r1-2"];
    return s;
  };
  const bar = () => $("[data-takebar]");
  const nums = () => $$("[data-takebar] [data-take-tab]").map((b) => b.textContent);
  /** Selects an ask, as a click on its label does, and waits for its chat with its take bar. */
  const select = async (ask: string) => {
    await until(() => $(`[data-flabel="${ask}"]`) !== null);
    $(`[data-flabel="${ask}"]`)!.click();
    await until(() => bar()?.getAttribute("data-takebar") === ask);
  };

  it("shows the selected ask's takes as tabs 1, 2, with Original apart", async () => {
    mount(twoAsks());
    await select("r1");
    expect(nums()).toEqual(["1", "2"]);
    expect($("[data-takebar] [data-original]")?.getAttribute("aria-pressed")).toBe("false");
    expect($("[data-takebar] [data-take-tab='2']")?.getAttribute("aria-pressed")).toBe("true");
    expect(named("[data-takebar] [data-keep]")).toBe("Keep take 2");
    // The take bar sits right under the chat's header, and the page has no card.
    expect(bar()?.previousElementSibling?.hasAttribute("data-head")).toBe(true);
    expect($(".tcard")).toBeNull();
    // The chat opens with the focus in its composer.
    await until(() => o!.shadow.activeElement === o!.textarea);
  });

  it("has the bar's look: Original as an icon, the tabs, a divider, and plain ✕ and ✓ icons", async () => {
    mount(twoAsks());
    await select("r1");
    const kids = () => [...bar()!.children].map((el) => el.className.split(" ")[0]);
    expect(kids()).toEqual(["tib", "ttabs", "tgrow", "tsep", "fib", "fib"]);
    const orig = $("[data-takebar] [data-original]")!;
    expect(orig.textContent).toBe("");
    expect(orig.querySelector("svg")).not.toBeNull();
    expect(orig.title).toContain("Original: your code on disk");
    // ✕ and ✓: only an icon, no text, no fill; the name is in the tooltip.
    for (const sel of ["[data-skip]", "[data-keep]"]) {
      expect($(`[data-takebar] ${sel}`)?.textContent).toBe("");
      expect($(`[data-takebar] ${sel}`)?.classList.contains("btn")).toBe(false);
    }
    expect($("[data-takebar] [data-keep]")?.title).toBe("Keep take 2: write it to your files");
    expect(css).toMatch(/\.ttab\[aria-pressed="true"\] \{[^}]*background: var\(--os-surface\)/);
    expect(css).toMatch(/\.fib\.keep \{[^}]*color: var\(--os-add\)/);
    // An ask with one take has no tabs, and one version has no version.
    await select("r2");
    expect(kids()).toEqual(["tib", "tgrow", "tsep", "fib", "fib"]);
    expect($("[data-takebar] [data-version]")).toBeNull();
  });

  it("has no take bar while the ask has no ready take", async () => {
    const s = emptyState();
    s.entries = [
      { id: "r1", at, who: "person", kind: "ask", text: "Bigger heading", selection: [{ src: PAGE_STAMPS.title }] },
    ];
    s.running = ["r1"];
    mount(s);
    await until(() => $("[data-flabel='r1']") !== null);
    $("[data-flabel='r1']")!.click();
    await until(() => $("[data-view='chat']") !== null);
    expect(bar()).toBeNull();
    // The planned take shows in the chat at once.
    await until(() => $("[data-take-msg='1']") !== null);
    expect($("[data-take-msg='1'] .tmstate")?.textContent).toBe("Being written");
  });

  it("keeps a skipped take in its place, struck through and off", async () => {
    mount(twoAsks());
    await select("r1");
    $("[data-takebar] [data-skip]")!.click();
    await until(() => fake.state.takes.find((t) => t.id === "r1-2")?.state === "skipped" && !o!.busy);
    await until(() => $("[data-takebar] [data-take-tab='2']")?.classList.contains("gone") === true);
    const two = $("[data-takebar] [data-take-tab='2']")!;
    expect(nums()).toEqual(["1", "2"]);
    expect(two.getAttribute("aria-disabled")).toBe("true");
    expect(two.getAttribute("aria-pressed")).toBe("false");
    expect(two.getAttribute("aria-label")).toBe("Take 2 · skipped");
    two.click();
    await sleep(20);
    expect(fake.state.takes.find((t) => t.id === "r1-2")?.state).toBe("skipped");
  });

  it("toggles Original and back to the chosen take, which stays marked", async () => {
    mount(twoAsks());
    await select("r1");
    $("[data-takebar] [data-original]")!.click();
    await until(() => fake.state.showing.length === 0);
    await until(() => $("[data-takebar] [data-original]")?.getAttribute("aria-pressed") === "true");
    // Original shows: take 2 stays chosen, with a quiet mark, and Keep is off.
    expect($("[data-takebar] [data-take-tab='2']")?.classList.contains("chosen")).toBe(true);
    expect($("[data-takebar] [data-keep]")?.getAttribute("aria-disabled")).toBe("true");
    $("[data-takebar] [data-original]")!.click();
    await until(() => fake.state.shown === "r1-2");
    // Take 1, then Original, then back: the toggle goes back to take 1.
    $("[data-takebar] [data-take-tab='1']")!.click();
    await until(() => fake.state.shown === "r1-1");
    $("[data-takebar] [data-original]")!.click();
    await until(() => fake.state.showing.length === 0);
    $("[data-takebar] [data-original]")!.click();
    await until(() => fake.state.shown === "r1-1");
  });

  it("shows the selected ask's take bar only; each ask has its own label with its title and its take", async () => {
    mount(twoAsks());
    await until(() => $$("[data-flabel]").length === 2);
    // Ask r1 has two takes and shows take 2: its label says so. Ask r2 has one take with one version.
    expect($$("[data-flabel]").map((l) => l.textContent)).toEqual(["ProjectCard 2", "Bigger heading"]);
    expect($("[data-flabel='r1']")?.dataset.state).toBe("ready");
    await select("r2");
    expect($$("[data-takebar]")).toHaveLength(1);
    expect($("[data-flabel='r2']")?.getAttribute("aria-expanded")).toBe("true");
    expect($("[data-flabel='r1']")?.getAttribute("aria-expanded")).toBe("false");
    await select("r1");
    expect($$("[data-takebar]")).toHaveLength(1);
    // A click on the frame's edge selects its ask too, and opens its chat.
    await until(() => $(`[data-frame="r2"] .fedge`) !== null);
    $(`[data-frame="r2"] .fedge`)!.click();
    await until(() => bar()?.getAttribute("data-takebar") === "r2");
    expect(o!.selectedAsk()?.id).toBe("r2");
    // No ask numbers anywhere: the labels and the chat name asks by their titles.
    expect(o!.shadow.textContent).not.toMatch(/Ask \d|ask \d/);
  });

  it("opens the chat from a label while the panel is closed", async () => {
    mount(twoAsks());
    expect(o!.open).toBe(false);
    await until(() => $("[data-flabel='r2']") !== null);
    $("[data-flabel='r2']")!.click();
    await until(() => o!.open && bar()?.getAttribute("data-takebar") === "r2");
    expect($("[data-view='chat']")).not.toBeNull();
    expect($("[data-head] h2")?.textContent).toBe("Bigger heading");
  });

  it("makes the next version with a refine, and lists the versions; ↑ and ↓ step them", async () => {
    mount(twoAsks());
    await select("r1");
    // The composer says what the message refines.
    expect($("[data-refine-chip]")?.textContent).toBe("Refine · Take 2");
    o!.textarea.value = "Tighter";
    o!.textarea.dispatchEvent(new Event("input"));
    await o!.send();
    await until(() => fake.asks.length === 1);
    expect(fake.asks[0]).toMatchObject({ ask: "r1", message: "Tighter" });
    // The run makes version 2 of take 2, and the ask shows it.
    await until(() => fake.state.takes.length === 4 && o!.thread.running.length === 0 && !o!.busy);
    const v2 = fake.state.takes.at(-1)!;
    expect(v2).toMatchObject({ no: 2, version: 2, line: "r1-2" });
    await until(() => $("[data-takebar] [data-version]")?.textContent === "v2");
    expect(nums()).toEqual(["1", "2"]);
    expect($("[data-flabel='r1']")?.textContent).toBe("ProjectCard 2 · v2");
    expect($("[data-refine-chip]")?.textContent).toBe("Refine · Take 2 v2");
    // The list: newest first, with its title, the message that made it, and a check on the one that shows.
    $("[data-takebar] [data-version]")!.click();
    await until(() => $$(".tvlist [role=option]").length === 2);
    const items = $$(".tvlist [role=option]");
    expect(items.map((x) => x.querySelector(".tvno")?.textContent)).toEqual(["v2", "v1"]);
    expect(items[0]!.querySelector(".tvmade")?.textContent).toBe("Tighter");
    expect(items[1]!.querySelector(".tvmade")?.textContent).toBe("The first take");
    expect(items.map((x) => x.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    items[1]!.click();
    await until(() => fake.state.shown === "r1-2" && !o!.busy);
    await until(() => $("[data-takebar] [data-version]")?.textContent === "v1");
    expect($$(".tvlist [role=option]")).toHaveLength(0);
    // ↑ goes to the newer version, ↓ to the older one.
    const key = (k: string) =>
      bar()!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true }));
    bar()!.querySelector<HTMLElement>("[data-original]")!.focus();
    key("ArrowUp");
    await until(() => fake.state.shown === v2.id && !o!.busy);
    key("ArrowDown");
    await until(() => fake.state.shown === "r1-2" && !o!.busy);
  });

  it("asks for new takes once the person drops the refine chip", async () => {
    mount(twoAsks());
    await select("r1");
    expect(o!.textarea.placeholder).toBe("Refine take 2");
    expect(off("[data-panel] [data-takes]")).toBe(true);
    $("[data-refine-drop]")!.click();
    await until(() => $("[data-refine-chip]") === null);
    expect(o!.textarea.placeholder).toBe("Ask for new takes");
    expect(off("[data-panel] [data-takes]")).toBe(false);
    o!.setCount(2);
    o!.textarea.value = "Two more ideas";
    o!.textarea.dispatchEvent(new Event("input"));
    await o!.send();
    await until(() => fake.asks.length === 1);
    // The ask shows the original first, so the run makes new takes, numbered after the ask's last take.
    expect(fake.asks[0]).toMatchObject({ ask: "r1", message: "Two more ideas", count: 2 });
    await until(() => o!.thread.running.length === 0 && fake.state.takes.length === 5 && !o!.busy);
    expect(
      fake.state.takes
        .filter((t) => t.of !== "r1" && t.of !== "r2")
        .map((t) => [t.no, t.version])
        .sort(),
    ).toEqual([
      [3, 1],
      [4, 1],
    ]);
  });

  it("brings the refine chip back when another take shows", async () => {
    mount(twoAsks());
    await select("r1");
    $("[data-refine-drop]")!.click();
    await until(() => $("[data-refine-chip]") === null);
    $("[data-takebar] [data-take-tab='1']")!.click();
    await until(() => fake.state.shown === "r1-1" && !o!.busy);
    await until(() => $("[data-refine-chip]")?.textContent === "Refine · Take 1");
  });

  it("names takes by their ask's title in the Changes and Export views when several asks have takes", async () => {
    mount(twoAsks());
    o!.setOpen(true);
    o!.setTab("export");
    await until(() => $$('[aria-label="Takes to export"] button').length === 3);
    expect($$('[aria-label="Takes to export"] button').map((b) => b.textContent)).toEqual([
      "Take 1 · ProjectCard",
      "Take 2 · ProjectCard",
      "Take 1 · Bigger heading",
    ]);
  });

  it("names a comment's take by its ask's title when several asks have takes", async () => {
    const s = twoAsks();
    s.comments = [
      {
        id: "m1",
        at: "2026-11-28T10:00:00Z",
        text: "Too tight",
        stamp: { src: PAGE_STAMPS.budget },
        file: "src/components/ProjectCard.tsx",
        line: 21,
        take: "r2-1",
        takeNo: 1,
        resolved: false,
      },
    ];
    mount(s);
    o!.setOpen(true);
    o!.setTab("changes");
    await until(() => $(".comment") !== null);
    expect($(".group .card")?.textContent).toContain("on Take 1 · Bigger heading");
  });
});

describe("a stale take", () => {
  const at = "2026-11-28T10:00:00Z";
  /** One ask with takes 1 and 2; take 2 shows. */
  const oneAsk = (): ThreadState => {
    const s = emptyState();
    s.entries = [
      { id: "r1", at, who: "person", kind: "takes", text: "Two ideas for the invoices" },
      { id: "r1", at, who: "agent", kind: "takes", text: "Done.", takes: [1, 2] },
    ];
    s.takes = [
      { id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [] },
      { id: "r1-2", no: 2, of: "r1", version: 1, line: "r1-2", state: "open", files: [] },
    ];
    s.shown = "r1-2";
    return s;
  };
  /** The server sends a new state, as after a check of the disk. */
  const serverSends = (change: (s: ThreadState) => void) => {
    const s = structuredClone(fake.state);
    change(s);
    s.seq += 1;
    fake.state = s;
    hot.emit("onsite:state", structuredClone(s));
  };
  const goStale = (s: ThreadState) => {
    s.takes[1]!.stale = ["src/pages/Invoices.tsx"];
    s.shown = "";
    s.showing = [];
  };
  const TOAST = "Take 2 was made on an older version of Invoices.tsx, so Onsite shows the original.";
  const QUESTION = "Take 1 was made on an older version of Invoices.tsx. Showing it may break the page.";
  const card = () => $("[data-question]");
  const key = (k: string, target: Element = o!.shadow.activeElement ?? o!.host) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));
  /** Selects ask r1 and waits for its chat with its take bar. */
  const openCard = async () => {
    await until(() => o!.frames().length > 0);
    o!.selectAsk("r1");
    await until(() => $("[data-takebar]") !== null);
  };

  // No native dialog anywhere: a call to one fails the test.
  const confirmBefore = window.confirm;
  beforeEach(() => {
    window.confirm = () => {
      throw new Error("window.confirm was called");
    };
  });
  afterEach(() => {
    window.confirm = confirmBefore;
  });

  it("says why once, as a toast, when the shown take gives way to the original", async () => {
    mount(oneAsk());
    o!.setOpen(true);
    await until(() => o!.thread.shown === "r1-2");
    serverSends(goStale);
    await until(() => o!.toast !== null);
    expect(o!.toast?.text).toBe(TOAST);
    expect($(".toast")?.textContent).toBe(TOAST);
    // Later states do not say it again.
    o!.toast = null;
    serverSends(() => {});
    await sleep(20);
    expect(o!.toast).toBeNull();
  });

  it("says why after a reload, when the dev server restarted with the take stale", async () => {
    // The tab showed take 2 before the reload.
    sessionStorage.setItem("onsite:shown", "r1-2");
    const s = oneAsk();
    goStale(s);
    mount(s);
    await until(() => o!.toast !== null);
    expect(o!.toast?.text).toBe(TOAST);
  });

  it("says nothing when the person shows the original", async () => {
    const s = oneAsk();
    s.takes[1]!.stale = ["src/pages/Invoices.tsx"];
    mount(s);
    await until(() => o!.thread.takes.length === 2);
    await o!.show("");
    expect(fake.state.shown).toBe("");
    expect(o!.toast).toBeNull();
  });

  it("is muted with “Older code”, asks before it shows, and offers Ask again", async () => {
    const s = oneAsk();
    s.takes[0]!.stale = ["src/pages/Invoices.tsx"];
    mount(s);
    await openCard();
    const one = $("[data-takebar] [data-take-tab='1']")!;
    expect(one.classList.contains("stale")).toBe(true);
    expect(one.title).toContain("Older code");
    expect($("[data-takebar] [data-take-tab='2']")!.classList.contains("stale")).toBe(false);
    expect(css).toMatch(/\.ttab\.stale \{[^}]*opacity/);
    // Take 2 is not stale: no Ask again.
    expect($("[data-takebar] [data-again]")).toBeNull();

    // The person says no: nothing changes.
    one.click();
    await until(() => card() !== null);
    expect(card()!.textContent).toContain(QUESTION);
    $("[data-question-no]")!.click();
    await sleep(20);
    expect(card()).toBeNull();
    expect(fake.state.shown).toBe("r1-2");

    // The person says yes: the take shows.
    $("[data-takebar] [data-take-tab='1']")!.click();
    await until(() => card() !== null);
    $("[data-question-yes]")!.click();
    await until(() => fake.state.shown === "r1-1");
    expect(card()).toBeNull();

    // Ask again starts a new run with the take's ask.
    await until(() => $("[data-takebar] [data-again]") !== null);
    $("[data-takebar] [data-again]")!.click();
    await until(() => fake.state.entries.filter((e) => e.who === "person").length === 2);
    expect(fake.state.entries.at(-1)?.text).toBe("Two ideas for the invoices");
    await until(() => o!.toast !== null);
    expect(o!.toast?.text).toBe("Asked again for Take 1 on the new code");
  });

  it("asks in a card that works with the keyboard, and gives the focus back to the control", async () => {
    const s = oneAsk();
    s.takes[0]!.stale = ["src/pages/Invoices.tsx"];
    mount(s);
    await openCard();
    const one = () => $("[data-takebar] [data-take-tab='1']")!;
    /** The person moves the focus to take 1 and presses it, as with the keyboard. */
    const press = async () => {
      one().focus();
      key("Shift", one());
      one().click();
      await until(() => card() !== null);
    };

    await press();
    expect(card()!.getAttribute("role")).toBe("alertdialog");
    expect(card()!.getAttribute("aria-label")).toBe("Show a take made on older code?");
    // The focus moves into the card, onto Show anyway.
    expect(o!.shadow.activeElement?.hasAttribute("data-question-yes")).toBe(true);
    // Escape cancels, and the focus goes back to take 1.
    key("Escape");
    expect(card()).toBeNull();
    expect(o!.shadow.activeElement?.getAttribute("data-take")).toBe("r1-1");
    await sleep(20);
    expect(fake.state.shown).toBe("r1-2");

    // Tab moves to Cancel, and Enter there cancels.
    await press();
    key("Tab");
    expect(o!.shadow.activeElement?.hasAttribute("data-question-no")).toBe(true);
    key("Enter");
    expect(card()).toBeNull();
    await sleep(20);
    expect(fake.state.shown).toBe("r1-2");

    // A press outside the card cancels; the page gets the press.
    await press();
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, composed: true }));
    expect(card()).toBeNull();
    await sleep(20);
    expect(fake.state.shown).toBe("r1-2");

    // Enter on Show anyway shows the take, and the new take button gets the focus.
    await press();
    key("Enter");
    await until(() => fake.state.shown === "r1-1" && !o!.busy);
    expect(card()).toBeNull();
    expect(o!.shadow.activeElement?.getAttribute("data-take")).toBe("r1-1");
  });

  it("asks before Original goes back to a stale chosen take, in the card", async () => {
    const s = oneAsk();
    s.entries[0]!.selection = [{ src: PAGE_STAMPS.budget }];
    s.takes[1]!.stale = ["src/pages/Invoices.tsx"];
    s.shown = "";
    s.showing = [];
    mount(s);
    o!.picked.set("r1", "r1-2");
    await openCard();
    $("[data-takebar] [data-original]")!.click();
    await until(() => card() !== null);
    expect(card()!.textContent).toContain("Take 2 was made on an older version of Invoices.tsx.");
    $("[data-question-yes]")!.click();
    await until(() => fake.state.shown === "r1-2");
  });
});

describe("two asks that show a take each", () => {
  const at = "2026-11-28T10:00:00Z";
  const stat = (path: string) => ({ path, status: "changed" as const, added: 2, removed: 1 });
  /**
   * Ask 1 on the budget with takes 1 and 2, ask 2 on the title with take 1.
   * Ask 1 shows take 2, ask 2 shows take 1, and both change styles.css.
   */
  const both = (): ThreadState => {
    const s = emptyState();
    s.entries = [
      {
        id: "r1",
        at,
        who: "person",
        kind: "takes",
        text: "Two ideas for the budget",
        selection: [{ src: PAGE_STAMPS.budget }],
      },
      { id: "r1", at, who: "agent", kind: "takes", text: "Done.", takes: [1, 2] },
      { id: "r2", at, who: "person", kind: "ask", text: "Bigger title", selection: [{ src: PAGE_STAMPS.title }] },
      { id: "r2", at, who: "agent", kind: "ask", text: "Done.", takes: [1] },
    ];
    s.takes = [
      {
        id: "r1-1",
        no: 1,
        of: "r1",
        version: 1,
        line: "r1-1",
        state: "open",
        files: [stat("src/components/ProjectCard.tsx")],
      },
      {
        id: "r1-2",
        no: 2,
        of: "r1",
        version: 1,
        line: "r1-2",
        state: "open",
        files: [stat("src/components/ProjectCard.tsx"), stat("src/styles.css")],
      },
      {
        id: "r2-1",
        no: 1,
        of: "r2",
        version: 1,
        line: "r2-1",
        state: "open",
        files: [stat("src/pages/Projects.tsx"), stat("src/styles.css")],
      },
    ];
    s.showing = ["r1-2", "r2-1"];
    s.shown = "r2-1";
    return s;
  };
  const pressed = (sel: string) => $(sel)?.getAttribute("aria-pressed");
  /** Selects an ask, as a click on its label does, and waits for its take bar. */
  const select = async (ask: string) => {
    await until(() => $(`[data-flabel="${ask}"]`) !== null);
    $(`[data-flabel="${ask}"]`)!.click();
    await until(() => $("[data-takebar]")?.getAttribute("data-takebar") === ask);
  };

  it("shows each ask's own take in its take bar, with its own Original, and names the ask that covers a file", async () => {
    mount(both());
    await select("r2");
    expect(pressed("[data-takebar] [data-original]")).toBe("false");
    expect($("[data-takebar] [data-covered]")).toBeNull();
    // Ask 1 shows its take 2 at the same time: its Original is off too.
    await select("r1");
    expect(pressed("[data-takebar] [data-original]")).toBe("false");
    expect(pressed("[data-takebar] [data-take-tab='2']")).toBe("true");
    // Ask 2's take holds styles.css, so the page shows ask 2's version of it. The note names the ask by its title.
    const note = $("[data-takebar] [data-covered]")!;
    expect(note.getAttribute("aria-label")).toBe("Bigger title holds styles.css");
    expect(note.title).toBe(
      "Bigger title holds styles.css. styles.css shows Take 1 of Bigger title, which is newer. Show the original for Bigger title to see Take 2's version.",
    );
  });

  it("toggles Original for one ask and leaves the other ask's take", async () => {
    mount(both());
    await select("r1");
    $("[data-takebar] [data-original]")!.click();
    await until(() => fake.state.showing.join() === "r2-1" && !o!.busy);
    expect(pressed("[data-takebar] [data-original]")).toBe("true");
    // Take 2 stays chosen, so the toggle goes back to it.
    expect($("[data-takebar] [data-take-tab='2']")?.classList.contains("chosen")).toBe(true);
    expect($("[data-takebar] [data-covered]")).toBeNull();
    // Ask 2 still shows its take.
    await select("r2");
    expect(pressed("[data-takebar] [data-original]")).toBe("false");
    // Back on ask 1: Original again brings take 2 back, next to ask 2's take.
    await select("r1");
    $("[data-takebar] [data-original]")!.click();
    await until(() => fake.state.showing.join() === "r1-2,r2-1" && !o!.busy);
    // A take of ask 1 switches ask 1 only.
    $("[data-takebar] [data-take-tab='1']")!.click();
    await until(() => fake.state.showing.join() === "r1-1,r2-1" && !o!.busy);
  });

  it("keeps one ask's take and leaves the other ask's take shown", async () => {
    mount(both());
    await select("r1");
    $("[data-takebar] [data-keep]")!.click();
    await until(() => fake.state.takes[1]?.state === "kept");
    expect(fake.state.takes.map((t) => t.state)).toEqual(["aside", "kept", "open"]);
    expect(fake.state.showing).toEqual(["r2-1"]);
    // Ask 1 is done: its label and its take bar go. Ask 2 keeps its label.
    await until(() => $("[data-flabel='r1']") === null && $("[data-takebar]") === null);
    expect($("[data-flabel='r2']")).not.toBeNull();
  });

  it("hides every shown take of a group with one press of the Alt view's Original", async () => {
    mount(both());
    await until(() => o!.thread.takes.length === 3);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
    await until(() => $$(".altlabel").length === 2);
    // The fake's first group holds every open take: ask 2's take is the one the page shows.
    $$(".altlabel")[0]!.click();
    const items = () => $$(".page .menu button");
    expect(items().find((b) => b.getAttribute("aria-checked") === "true")?.textContent).toContain(
      "Take 1 · Bigger title",
    );
    const call = vi.spyOn(o!.client, "call");
    items()[0]!.click();
    // Ask 1's take 2 is in the group too: both asks show the original, in one switch.
    await until(() => fake.state.showing.length === 0 && !o!.busy);
    expect(call.mock.calls.filter(([route]) => route === "POST show")).toEqual([["POST show", { take: "" }]]);
    expect(items()[0]!.getAttribute("aria-checked")).toBe("true");
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt", cancelable: true }));
  });

  it("hides only the asks whose shown take is in the group, one switch per ask", async () => {
    mount(both());
    await until(() => o!.thread.showing.length === 2);
    await o!.hideTakes(["r1-1", "r1-2"]);
    expect(fake.state.showing).toEqual(["r2-1"]);
    await o!.hideTakes(["r1-1"]);
    expect(fake.state.showing).toEqual(["r2-1"]);
  });

  describe("a new ask", () => {
    const el = (stamp: string) => document.querySelector<HTMLElement>(`[data-onsite-src="${stamp}"]`)!;
    /** The words about the base, in the Send or Queue tooltip. */
    const hint = () => more("[data-send]");
    /** Sends an ask and returns the base it named. */
    const sendBase = async () => {
      const ask = vi.spyOn(fake.routes, "POST ask");
      o!.textarea.value = "Tighter";
      o!.textarea.dispatchEvent(new Event("input"));
      await o!.send();
      expect(ask).toHaveBeenCalledOnce();
      return ask.mock.calls[0]![0].base;
    };

    it("builds on the take that serves the selected element, not on the take shown last", async () => {
      mount(both());
      o!.setOpen(true);
      await until(() => o!.thread.takes.length === 3 && $("[data-asks]") !== null);
      expect(hint()).toBe("On Take 1 · Bigger title");
      // The budget's file is in ask 1's take 2 only.
      o!.togglePin(el(PAGE_STAMPS.budget));
      expect(hint()).toBe("On Take 2 · Two ideas for");
      expect(o!.textarea.placeholder).toBe("Say what to change");
      expect(await sendBase()).toBe("r1-2");
    });

    it("builds on the newer ask's take when the selected elements show takes of two asks, and says so", async () => {
      // Ask 1 shows its take last, so the newer ask is not the one shown last.
      mount({ ...both(), shown: "r1-2" });
      o!.setOpen(true);
      await until(() => o!.thread.takes.length === 3 && $("[data-asks]") !== null);
      expect(hint()).toBe("On Take 2 · Two ideas for");
      o!.togglePin(el(PAGE_STAMPS.budget));
      o!.togglePin(el(PAGE_STAMPS.title));
      expect(hint()).toBe("On Take 1 of Bigger title, the newer ask");
      expect(await sendBase()).toBe("r2-1");
    });

    it("builds on the take shown last when no shown take holds the selected element's file", async () => {
      mount(both());
      o!.setOpen(true);
      await until(() => o!.thread.takes.length === 3 && $("[data-asks]") !== null);
      o!.togglePin(document.querySelector("main")!);
      expect(hint()).toBe("On Take 1 · Bigger title");
      expect(await sendBase()).toBe("r2-1");
    });

    it("lets a queued ask build on a finished ask's take that serves the selection, never on the working run's", async () => {
      const s = both();
      s.running = ["r2"];
      s.entries = s.entries.filter((e) => !(e.id === "r2" && e.who === "agent"));
      mount(s, 2, { runsAtOnce: 1 });
      o!.setOpen(true);
      await until(() => named("[data-send]") === "Queue");
      // The title shows the working run's take: the queued ask starts from the disk.
      o!.togglePin(el(PAGE_STAMPS.title));
      expect(hint()).toContain("it starts when the run before it ends");
      // With the budget too, it builds on ask 1's take, and names the ask.
      o!.togglePin(el(PAGE_STAMPS.budget));
      expect(hint()).toContain("it builds on Take 2 of Two ideas for");
      expect(await sendBase()).toBe("r1-2");
    });
  });

  it("exports the shown take of each ask by default", async () => {
    mount(both());
    o!.setOpen(true);
    o!.setTab("export");
    await until(() => $$('[aria-label="Takes to export"] button').length === 3);
    expect(o!.exportChosen()).toEqual(["r1-2", "r2-1"]);
  });
});

describe("the frame of an ask", () => {
  const at = "2026-11-28T10:00:00Z";
  const frames = (run = "r1") => $$(`.box.frame[data-frame="${run}"]`);
  const framed = (run = "r1") => frames(run).length;
  const label = (ask = "r1") => $(`[data-flabel="${ask}"]`);
  const card = () => $("[data-takebar]");
  /** A take's tab in the take bar, by the take's name: "Take 2" finds "Take 2 · a ring". */
  const seg = (name: string) =>
    $$("[data-takebar] [data-take-tab]").find((b) => b.getAttribute("aria-label")?.split(" · ")[0] === name);
  const key = (el: HTMLElement, k: string) =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));
  /** Selects an ask, as a click on its label does, and waits for its take bar. */
  const select = async (ask = "r1") => {
    await until(() => label(ask) !== null);
    label(ask)!.click();
    await until(() => o!.selectedAsk()?.id === ask && $("[data-view='chat']") !== null);
  };

  /** A run on the budget, finished with `n` open takes, the first one shown. */
  const done = (n: number): ThreadState => {
    const s = emptyState();
    s.entries = [
      {
        id: "r1",
        at,
        who: "person",
        kind: n > 1 ? "takes" : "ask",
        text: "Make the budget clearer",
        selection: [{ src: PAGE_STAMPS.budget }],
        steps: [{ tool: "src_edit", path: "src/components/ProjectCard.tsx", take: 1, from: 21, to: 27 }],
      },
      { id: "r1", at, who: "agent", kind: n > 1 ? "takes" : "ask", text: "Done.", takes: [] },
    ];
    s.takes = Array.from({ length: n }, (_, i) => ({
      id: `r1-${i + 1}`,
      no: i + 1,
      of: "r1",
      version: 1,
      line: `r1-${i + 1}`,
      state: "open" as const,
      files: [],
      label: ["a bar", "a ring", "a bigger title"][i],
    }));
    s.shown = "r1-1";
    s.showing = ["r1-1"];
    return s;
  };

  it("keeps one label on the page while the run works: a new step changes it, a missing element keeps it in place", async () => {
    const s = emptyState();
    s.entries = [
      {
        id: "r7",
        at,
        who: "person",
        kind: "ask",
        text: "Make the budget clearer",
        selection: [{ src: PAGE_STAMPS.budget, comp: "ProjectCard" }],
        steps: [{ tool: "src_read", path: "src/components/ProjectCard.tsx" }],
      },
    ];
    s.running = ["r7"];
    // A box on screen, so the layer shows the label (happy-dom has no layout).
    const budget = document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;
    budget.getBoundingClientRect = () => new DOMRect(100, 200, 180, 40);
    mount(s);
    await until(() => label("r7") !== null);
    const l = label("r7")!;
    expect(l.hidden).toBe(false);
    expect(l.dataset.state).toBe("working");
    expect(l.textContent).toBe("ProjectCard");
    expect(l.title).toBe("ProjectCard, working: Reading ProjectCard.tsx");
    // The label is a tab on the outline's top-left corner: the outline is 4 px out, and the tab's bottom is on
    // the outline's top edge, with no gap.
    expect(l.style.left).toBe("96px");
    expect(l.style.top).toBe(`${200 - 4 - 20}px`);
    expect(l.dataset.side).toBe("above");
    // The turn's one step line in the chat shows the same words as the label while the run works.
    await select("r7");
    expect($("[data-now]")?.textContent).toBe("Reading ProjectCard.tsx");
    // A new step: the same label, with the new step, once the first words had their while. Its fade-in does
    // not play again.
    const next = structuredClone(fake.state);
    next.entries[0]!.steps!.push({ tool: "src_read", path: "src/data.ts" });
    next.seq += 5;
    hot.emit("onsite:state", next);
    await until(() => $("[data-now]")?.textContent === "Reading data.ts", 2000);
    expect(l.title).toBe("ProjectCard, working: Reading data.ts");
    expect(label("r7")).toBe(l);
    expect($$("[data-flabel]")).toHaveLength(1);
    // The budget leaves the page: the selected ask's label stays at its last place.
    const place = [l.style.left, l.style.top];
    const parent = budget.parentElement!;
    budget.remove();
    o!.layer.draw();
    expect(l.isConnected).toBe(true);
    expect(l.hidden).toBe(false);
    expect([l.style.left, l.style.top]).toEqual(place);
    // On another page, it hides.
    const href = location.href;
    history.replaceState(null, "", "#/elsewhere");
    o!.layer.position();
    expect(l.hidden).toBe(true);
    history.replaceState(null, "", href);
    // The budget is back: the layer draws the frame on it again when it places.
    parent.append(budget);
    o!.layer.position();
    expect(label("r7")).toBe(l);
    expect(l.hidden).toBe(false);
    expect(framed("r7")).toBe(1);
  });

  it("frames only the selection while the run works; a write inside it pulses the frame, a write outside flashes", async () => {
    const s = emptyState();
    s.entries = [
      {
        id: "r7",
        at,
        who: "person",
        kind: "ask",
        text: "Make the budget clearer",
        selection: [{ src: PAGE_STAMPS.budget }],
        steps: [{ tool: "src_read", path: "src/components/ProjectCard.tsx" }],
      },
    ];
    s.running = ["r7"];
    mount(s);
    await until(() => framed("r7") === 1);
    expect(frames("r7")[0]?.classList.contains("working")).toBe(true);
    // The panel is closed: the frame and its label show without Alt and without the panel.
    expect(o!.open).toBe(false);
    expect(label("r7")?.querySelector(".spin")).not.toBeNull();
    hot.emit("onsite:flash", {
      take: "r7-1",
      path: "x",
      from: 1,
      to: 2,
      marks: { stamps: [PAGE_STAMPS.title], selectors: [] },
    });
    hot.emit("vite:afterUpdate");
    // A write outside the frame flashes; the frame does not grow.
    await until(() => $$("[data-flash]").length === 1);
    expect(framed("r7")).toBe(1);
    // A write inside the frame: no outline on what changed, one pulse of the frame.
    await sleep(800);
    hot.emit("onsite:flash", {
      take: "r7-1",
      path: "x",
      from: 3,
      to: 4,
      marks: { stamps: [PAGE_STAMPS.budget], selectors: [] },
    });
    hot.emit("vite:afterUpdate");
    await until(() => $$("[data-pulse]").length === 1);
    expect($$("[data-flash]")).toHaveLength(0);
    expect(framed("r7")).toBe(1);
  });

  it("stays after the run with its take bar, and goes when its takes are kept", async () => {
    mount();
    o!.setOpen(true);
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!);
    o!.textarea.value = "Make the budget easier to read";
    o!.textarea.dispatchEvent(new Event("input"));
    o!.setCount(2);
    await o!.send();
    await until(() => o!.thread.running.length === 0 && seg("Take 2") !== undefined && !o!.busy);
    expect(frames().length).toBeGreaterThan(0);
    expect(frames().every((b) => b.classList.contains("done"))).toBe(true);
    expect(label()?.dataset.state).toBe("ready");
    expect($$("[data-takebar] [data-take-tab]").map((b) => b.textContent)).toEqual(["1", "2"]);
    expect($("[data-takebar] [data-original]")?.getAttribute("aria-pressed")).toBe("false");
    // The take's note goes on its own line of the tooltip.
    expect(seg("Take 2")?.title).toBe(`Take 2 · a ring with the amount left\n${FAKE_NOTES[1]}`);
    // Only the selected element is framed, not the elements the takes changed (the fake server's marks).
    await sleep(100);
    expect(frames()).toHaveLength(1);

    // Switch, skip and keep from the take bar.
    seg("Take 2")!.click();
    await until(
      () => fake.state.shown === "r1-2" && seg("Take 2")?.getAttribute("aria-pressed") === "true" && !o!.busy,
    );
    $("[data-skip]")!.click();
    await until(() => fake.state.takes[1]?.state === "skipped");
    await until(() => seg("Take 2")?.classList.contains("gone") === true && !o!.busy);
    // The skipped take keeps its place, struck through and off.
    const kinds = $$("[data-takebar] [data-take-tab]").map((b) =>
      ["ready", "gone", "chosen"].filter((c) => b.classList.contains(c)),
    );
    expect(kinds).toEqual([["ready", "chosen"], ["gone"]]);
    expect(seg("Take 2")?.getAttribute("aria-disabled")).toBe("true");
    // Original shows now, and take 1 is the chosen take: Original toggles back to it.
    expect($("[data-takebar] [data-original]")?.getAttribute("aria-pressed")).toBe("true");
    expect(seg("Take 1")?.getAttribute("aria-pressed")).toBe("false");
    // ✕ and ✓ act on the shown take: they are off while the original shows.
    expect($("[data-keep]")?.getAttribute("aria-disabled")).toBe("true");
    $("[data-keep]")!.click();
    await sleep(20);
    expect(fake.state.takes[0]?.state).toBe("open");
    $("[data-takebar] [data-original]")!.click();
    await until(() => fake.state.shown === "r1-1" && !o!.busy);
    expect($("[data-keep]")?.getAttribute("aria-disabled")).toBeNull();
    expect($("[data-keep]")?.getAttribute("aria-label")).toBe("Keep take 1");
    expect($("[data-keep]")?.title).toBe("Keep take 1: write it to your files");
    $("[data-keep]")!.click();
    await until(() => fake.state.takes[0]?.state === "kept");
    await until(() => framed() === 0 && card() === null && label() === null);
  });

  it("goes when its takes are skipped, and comes back with an undo", async () => {
    mount(done(1));
    await select();
    $("[data-skip]")!.click();
    await until(() => framed() === 0 && label() === null);
    const change = fake.state.entries.at(-1)!.id;
    await o!.undo(change);
    await until(() => label() !== null);
  });

  it("keeps ✕ and ✓ dim and in view when they cannot act; Original is orange while it is on", () => {
    expect(css).toMatch(/\.fib\[aria-disabled="true"\] \{ color: var\(--os-muted\); opacity: \.45;/);
    expect(css).toMatch(/\.tib\[aria-pressed="true"\] \{ color: var\(--os-mark\); \}/);
    // The label: a tab of the mark colour with white text, round on top only, and a white tab with a border of
    // the mark colour while a run works. Inside the outline, only its bottom-right corner is round.
    expect(css).toMatch(
      /\.flabel \{[^}]*border-radius: 6px 6px 0 0; border: 1\.5px solid var\(--os-mark\); background: var\(--os-mark\); color: #fff; font: 600 11px/,
    );
    expect(css).toMatch(/\.flabel\[data-side="inside"\] \{ border-radius: 0 0 6px 0; \}/);
    expect(css).toMatch(/\.flabel\[data-state="working"\][^{]*\{ background: #fff; color: #17181a; \}/);
    expect(css).toMatch(/\.frame \{ border-radius: 0 4px 4px 4px; \}/);
  });

  it("switches takes with Left and Right, shows the original with O, and keeps with Enter, in the take bar", async () => {
    mount(done(3));
    await select();
    const c = card()!;
    const orig = c.querySelector<HTMLElement>("[data-original]")!;
    orig.focus();
    key(c, "ArrowRight");
    await until(() => fake.state.shown === "r1-2");
    // The focus stays in the take bar across the draw.
    await until(() => o!.thread.shown === "r1-2" && !o!.busy);
    expect(o!.shadow.activeElement).toBe(orig);
    key(c, "ArrowLeft");
    await until(() => fake.state.shown === "r1-1" && !o!.busy);
    // At the left end, Left does nothing: Original is not one of the takes.
    key(c, "ArrowLeft");
    await sleep(20);
    expect(fake.state.shown).toBe("r1-1");
    key(c, "o");
    await until(() => fake.state.showing.length === 0 && !o!.busy);
    key(c, "o");
    await until(() => fake.state.shown === "r1-1" && !o!.busy);
    // Out of the take bar, the keys are not the bar's.
    key(o!.textarea, "ArrowRight");
    await sleep(20);
    expect(fake.state.shown).toBe("r1-1");
    seg("Take 3")!.click();
    await until(() => fake.state.shown === "r1-3" && !o!.busy);
    key(card()!, "Enter");
    await until(() => fake.state.takes[2]?.state === "kept");
    await until(() => card() === null);
  });

  it("puts a dot on the label of an ask with news, until the person opens it", async () => {
    mount(done(1));
    await until(() => label() !== null);
    // A new tab has seen every ask so far.
    expect(label()?.querySelector(".fnews")).toBeNull();
    // A new ask is selected; ask 1 is not. A run of ask 1 ends while the person looks at the new ask's chat.
    o!.setOpen(true);
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.title}"]`)!);
    o!.textarea.value = "Bigger title";
    o!.textarea.dispatchEvent(new Event("input"));
    await o!.send();
    const mine = o!.askId;
    expect(mine).not.toBe("r1");
    await until(() => o!.thread.running.length === 0 && !o!.busy);
    // The new ask's run ended while its chat showed: no news there.
    expect(label(mine)?.querySelector(".fnews")).toBeNull();
    // A refine of ask 1 from elsewhere, such as another tab.
    fake.routes["POST ask"]({ message: "Tighter", count: 1, ask: "r1", context: { selection: [] } as never });
    await until(() => o!.thread.running.length === 0 && o!.thread.takes.length === 3 && !o!.busy);
    await until(() => label("r1")?.querySelector(".fnews") !== null);
    expect(label("r1")?.getAttribute("aria-label")).toContain("has news");
    // The list of asks shows the dot too.
    o!.showList();
    o!.setOpen(true);
    await until(() => $("[data-ask='r1'] [data-news]") !== null);
    // Opening the ask clears it.
    await select("r1");
    await until(() => label("r1")?.querySelector(".fnews") === null);
    expect(JSON.parse(sessionStorage.getItem("onsite:seen") ?? "{}").r1.seq).toBe(o!.thread.asks[0]!.seq);
  });

  it("keeps its outline when React puts a new element in place of the framed one", async () => {
    mount(done(1));
    await until(() => framed() === 1);
    const box = frames()[0]!;
    // The outline of a new frame fades in once.
    expect(box.classList.contains("fresh")).toBe(true);
    const budget = document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;
    budget.replaceWith(budget.cloneNode(true));
    o!.layer.draw();
    expect(frames()).toEqual([box]);
    // For a moment the element is gone: the outline stays, hidden, and comes back without a fade.
    const parent = document.querySelector(`[data-onsite-src="${PAGE_STAMPS.card}"]`)!;
    const again = parent.firstElementChild!;
    again.remove();
    o!.layer.draw();
    expect(box.isConnected).toBe(true);
    expect(box.hidden).toBe(true);
    parent.append(again);
    o!.layer.draw();
    expect(frames()).toEqual([box]);
  });

  it("gives way to the Alt view, and comes back without its entrance", async () => {
    // A box on screen, so the layer shows the label (happy-dom has no layout).
    const el = document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;
    el.getBoundingClientRect = () => new DOMRect(100, 200, 180, 40);
    mount(done(1));
    await select();
    const l = label()!;
    expect(l.hidden).toBe(false);
    o!.toggleAltView();
    // The label stays, hidden, so it does not fade in again after the Alt view.
    expect(l.hidden).toBe(true);
    expect(framed()).toBe(0);
    o!.toggleAltView();
    expect(label()).toBe(l);
    expect(l.hidden).toBe(false);
  });

  it("draws a still frame and label under reduced motion", () => {
    const reduced = reducedCss;
    expect(css).toMatch(/\.frame\.working \{[^}]*animation: os-ants/);
    expect(reduced).toMatch(/\.frame\.working, \.flabel,[^{]*\{ animation: none; \}/);
  });

  describe("its corners and its label", () => {
    /** Puts the budget on screen at 100, 200, 180 × 40 (happy-dom has no layout): its outline is 188 × 48. */
    const onScreen = () => {
      const el = document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;
      el.getBoundingClientRect = () => new DOMRect(100, 200, 180, 40);
    };
    /** The dash offsets of a frame's four corner brackets. */
    const offsets = (run = "r1") =>
      [...frames(run)[0]!.querySelectorAll(".fcorners path")].map((p) => Number(p.getAttribute("stroke-dashoffset")));
    const rest = cornerDashes(188, 48, null)!;
    const move = (x: number, y: number) =>
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, bubbles: true }));
    const away = (ask = "r1") => label(ask)!.hasAttribute("data-away");
    /** A run on the budget that works now. */
    const working = (): ThreadState => {
      const s = emptyState();
      s.entries = [
        {
          id: "r1",
          at,
          who: "person",
          kind: "ask",
          text: "Make the budget clearer",
          selection: [{ src: PAGE_STAMPS.budget }],
          steps: [{ tool: "src_read", path: "src/components/ProjectCard.tsx" }],
        },
      ];
      s.running = ["r1"];
      return s;
    };

    it("draws the outline as four sharp corners on the box's real corners, or as a line, or not at all", async () => {
      onScreen();
      mount(done(1));
      await until(() => framed() === 1);
      expect(o!.layer.root.dataset.outline).toBe("corners");
      const paths = [...frames()[0]!.querySelectorAll(".fcorners path")];
      expect(paths).toHaveLength(4);
      // One closed path round the outline, inset by half the line, from the top-left corner.
      expect(paths.map((p) => p.getAttribute("d"))).toEqual(Array(4).fill(rest.d));
      expect(paths.map((p) => p.getAttribute("stroke-dasharray"))).toEqual(rest.dashes.map((d) => d.array));
      expect(offsets()).toEqual(rest.dashes.map((d) => d.offset));
      // Square ends and joins, as in the logo. A queued ask's corners are faint.
      expect(css).toMatch(/\.fcorners \{[^}]*stroke-linecap: square; stroke-linejoin: miter;/);
      expect(css).toMatch(/\.frame\.queued \.fcorners \{ opacity: \.55; \}/);
      // Line: today's outline. None: no outline, and the frame's edges still take a click.
      await o!.setFramePrefs({ outline: "line" });
      expect(o!.layer.root.dataset.outline).toBe("line");
      expect(css).toMatch(/\.page\[data-outline="line"\] \.frame\.done \{ box-shadow: inset/);
      expect(css).toMatch(/\.page:not\(\[data-outline="corners"\]\) \.fcorners \{ display: none; \}/);
      await o!.setFramePrefs({ outline: "none" });
      expect(o!.layer.root.dataset.outline).toBe("none");
      frames()[0]!.querySelector<HTMLElement>(".fedge")!.click();
      await until(() => o!.selectedAsk()?.id === "r1");
    });

    it("moves a working frame's corners with the logo, and keeps them still with Frame animation Off", async () => {
      onScreen();
      mount(working());
      await until(() => framed() === 1 && o!.logo.moving);
      // Corner hops: the brackets leave the corners together, on the logo's clock.
      await until(() => offsets().some((x, i) => Math.abs(x - rest.dashes[i]!.offset) > 1));
      await o!.setFramePrefs({ motion: "off" });
      expect(offsets()).toEqual(rest.dashes.map((d) => d.offset));
      // The icon still moves; the frame's corners do not.
      await sleep(900);
      expect(o!.logo.moving).toBe(true);
      expect(offsets()).toEqual(rest.dashes.map((d) => d.offset));
    });

    it("keeps a working frame's corners still under reduced motion and with Pulse", async () => {
      onScreen();
      mount(working());
      fake.prefs = { ...fake.prefs, working: "pulse" };
      await until(() => framed() === 1 && o!.working === "pulse");
      await sleep(900);
      expect(offsets()).toEqual(rest.dashes.map((d) => d.offset));
      await o!.setMotionPref("reduce");
      await o!.setWorking("hops");
      await sleep(900);
      expect(o!.logo.moving).toBe(false);
      expect(offsets()).toEqual(rest.dashes.map((d) => d.offset));
    });

    it("shows its label on hover, while the chat is open, always or never, by Frame labels", async () => {
      onScreen();
      mount(done(1));
      await until(() => label() !== null && framed() === 1);
      // On hover, by default: away until the pointer is on the frame. It keeps its place and takes no clicks.
      expect(away()).toBe(true);
      expect(css).toMatch(/\.flabel\[data-away\]:not\(:focus-visible\) \{ opacity: 0; pointer-events: none;/);
      move(150, 220);
      expect(away()).toBe(false);
      // On the outline's edge, 4 px out from the element.
      move(97, 220);
      expect(away()).toBe(false);
      move(20, 20);
      expect(away()).toBe(true);
      // Where the label sits, above the outline.
      move(110, 186);
      expect(away()).toBe(false);
      move(20, 20);
      // The ask's chat is open: the label shows wherever the pointer is.
      await select();
      expect(away()).toBe(false);
      o!.setOpen(false);
      await until(() => away());
      await o!.setFramePrefs({ labels: "always" });
      expect(away()).toBe(false);
      expect(label()!.hidden).toBe(false);
      // Off: never, and the frame's edges still open the ask.
      await o!.setFramePrefs({ labels: "off" });
      move(150, 220);
      expect(label()!.hidden).toBe(true);
      o!.askId = "";
      frames()[0]!.querySelector<HTMLElement>(".fedge")!.click();
      await until(() => o!.selectedAsk()?.id === "r1");
    });
  });

  it("sets nothing on the app's elements", async () => {
    const before = appAttributes();
    mount(done(2));
    await select();
    seg("Take 2")!.click();
    await until(() => fake.state.shown === "r1-2");
    expect(appAttributes()).toEqual(before);
  });
});

describe("↑ and ↓ move the hover up and down the page", () => {
  const budget = () => document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;
  const card = () => document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.card}"]`)!;
  const main = () => document.querySelector<HTMLElement>("main")!;
  const move = (el: Element, altKey = true) => el.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, altKey }));
  /** Presses an arrow key on the page, and returns true when the overlay took it. */
  const arrow = (key: "ArrowUp" | "ArrowDown", altKey = true, target: EventTarget = document.body) => {
    const e = new KeyboardEvent("keydown", { key, altKey, bubbles: true, cancelable: true });
    target.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const hoverTag = () => $(".box.hover .tag")?.textContent ?? "";

  it("moves to the stamped element around the hover, and back down the same way", () => {
    mount();
    move(budget());
    expect(o!.hover).toBe(budget());
    expect(arrow("ArrowUp")).toBe(true);
    expect(o!.hover).toBe(card());
    expect(hoverTag()).toContain("ProjectCard");
    arrow("ArrowUp");
    expect(o!.hover).toBe(main());
    // At the top it stays, and the page does not scroll.
    expect(arrow("ArrowUp")).toBe(true);
    expect(o!.hover).toBe(main());
    arrow("ArrowDown");
    expect(o!.hover).toBe(card());
    arrow("ArrowDown");
    expect(o!.hover).toBe(budget());
    // At the bottom it stays.
    expect(arrow("ArrowDown")).toBe(true);
    expect(o!.hover).toBe(budget());
  });

  it("keeps one hover box, which glides to the next element and stops gliding after", async () => {
    mount();
    move(budget());
    const box = $(".box.hover")!;
    expect(box.classList.contains("glide")).toBe(false);
    arrow("ArrowUp");
    // The same box moved: it glides there, with the new label.
    expect($$(".box.hover")).toHaveLength(1);
    expect($(".box.hover")).toBe(box);
    expect(box.classList.contains("glide")).toBe(true);
    expect(hoverTag()).toContain("ProjectCard");
    // After the glide, a scroll moves it at once.
    await sleep(MOTION.hover + 30);
    expect(box.classList.contains("glide")).toBe(false);
    expect(css).toMatch(/\.hover\.glide \{ transition: left 200ms/);
  });

  it("shows on the hover's label which arrow keys can move it", () => {
    mount();
    const walk = () => $(".box.hover .tag .walk")?.dataset.walk ?? "";
    move(budget());
    // The budget has stamped elements around it and none inside.
    expect(walk()).toBe("↑");
    arrow("ArrowUp");
    expect(walk()).toBe("↑↓");
    arrow("ArrowUp");
    // main is the top: nothing stamped around it.
    expect(walk()).toBe("↓");
    expect($(".box.hover .tag .walk")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("goes down to the first stamped element inside when it has not climbed", () => {
    mount();
    move(main());
    arrow("ArrowDown");
    expect(o!.hover).toBe(document.querySelector("h1"));
  });

  it("selects the element the hover moved to on an Alt-click of the same element", () => {
    mount();
    move(budget());
    arrow("ArrowUp");
    budget().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }));
    expect(o!.pins).toEqual([card()]);
    expect(o!.quick).toBe(true);
  });

  it("keeps the moved hover while the pointer stays on the element, and starts again on another", () => {
    mount();
    move(budget());
    arrow("ArrowUp");
    move(budget());
    expect(o!.hover).toBe(card());
    move(document.querySelector("h1")!);
    expect(o!.hover).toBe(document.querySelector("h1"));
    move(budget());
    expect(o!.hover).toBe(budget());
  });

  it("works in Select mode without Alt, and leaves the arrows alone when nothing is picked", () => {
    mount();
    expect(arrow("ArrowUp", false)).toBe(false);
    o!.setMode("select");
    move(budget(), false);
    expect(arrow("ArrowUp", false)).toBe(true);
    expect(o!.hover).toBe(card());
  });

  it("leaves the arrows to a text field, also with Alt held: Alt+↑ moves the caret there", () => {
    mount();
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    o!.setMode("select");
    move(budget(), false);
    expect(arrow("ArrowUp", false, input)).toBe(false);
    expect(arrow("ArrowUp", true, input)).toBe(false);
    expect(arrow("ArrowDown", true, input)).toBe(false);
    expect(o!.hover).toBe(budget());
    // Out of the field, Alt and the arrows move the hover again.
    input.blur();
    expect(arrow("ArrowUp", true)).toBe(true);
    expect(o!.hover).toBe(card());
  });

  it("leaves the arrows to the quick chat's text, also with Alt held", async () => {
    mount();
    budget().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }));
    await sleep(0);
    expect(o!.shadow.activeElement).toBe(o!.textarea);
    move(budget());
    const e = new KeyboardEvent("keydown", {
      key: "ArrowUp",
      altKey: true,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    o!.textarea.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(o!.hover).toBe(budget());
  });
});

describe("the panel's asks", () => {
  const at = "2026-11-28T10:00:00Z";
  const altClick = (el: Element) =>
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }));
  const budget = () => document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;
  /** Ask r1 on the budget with takes 1 and 2, take 2 shown; ask r2 on the title with take 1. */
  const twoAsks = (): ThreadState => {
    const s = emptyState();
    s.entries = [
      {
        id: "r1",
        at,
        who: "person",
        kind: "takes",
        text: "Two ideas for the budget",
        selection: [{ src: PAGE_STAMPS.budget, comp: "ProjectCard" }],
      },
      { id: "r1", at, who: "agent", kind: "takes", text: "Done.", takes: [1, 2] },
      { id: "r2", at, who: "person", kind: "ask", text: "Bigger heading", selection: [{ src: PAGE_STAMPS.title }] },
      { id: "r2", at, who: "agent", kind: "ask", text: "Done.", takes: [1] },
    ];
    s.takes = [
      { id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [] },
      { id: "r1-2", no: 2, of: "r1", version: 1, line: "r1-2", state: "open", files: [] },
      { id: "r2-1", no: 1, of: "r2", version: 1, line: "r2-1", state: "open", files: [] },
    ];
    s.shown = "r1-2";
    s.showing = ["r1-2", "r2-1"];
    return s;
  };
  const type = (text: string) => {
    o!.textarea.value = text;
    o!.textarea.dispatchEvent(new Event("input"));
  };

  it("opens on the list of asks; a row opens the ask's chat with only its messages, and ‹ Asks goes back", async () => {
    mount(twoAsks());
    o!.setOpen(true);
    await until(() => $$("[data-asks] [data-ask]").length === 2);
    // Newest first, each with its title, its first message and its state.
    expect($$("[data-asks] .atitle").map((x) => x.textContent)).toEqual(["Bigger heading", "ProjectCard"]);
    expect($$("[data-asks] .afirst").map((x) => x.textContent)).toEqual(["Bigger heading", "Two ideas for the budget"]);
    expect($$("[data-asks] .astate").map((x) => x.textContent)).toEqual(["Ready", "Ready"]);
    expect($("[data-summary]")?.textContent).toBe("2 ready");
    expect($(".head h2")?.textContent).toBe("Asks");
    $("[data-ask='r1'] .aopen")!.click();
    expect(o!.askId).toBe("r1");
    expect($(".head h2")?.textContent).toBe("ProjectCard");
    expect($$(".turn").map((t) => t.dataset.run)).toEqual(["r1"]);
    // The ask's take bar shows under the header.
    await until(() => $("[data-takebar]")?.getAttribute("data-takebar") === "r1");
    $("[data-back-list]")!.click();
    expect(o!.askId).toBe("");
    expect($("[data-asks]")).not.toBeNull();
  });

  it("sends a message in an ask's chat to that ask: a refine while it shows a take, new takes while it shows the original", async () => {
    mount(twoAsks());
    o!.setAsk("r1");
    o!.setOpen(true);
    await until(() => $(".turn") !== null);
    expect(o!.textarea.placeholder).toBe("Refine take 2");
    expect(more("[data-send]")).toBe("Makes the next version of take 2 in ProjectCard");
    // A refine makes one take: the takes button is off.
    expect(off("[data-takes]")).toBe(true);
    type("Tighter");
    await o!.send();
    await until(() => fake.asks.length === 1);
    expect(fake.asks[0]).toMatchObject({ message: "Tighter", ask: "r1" });
    expect(fake.asks[0]?.title).toBeUndefined();
    expect(fake.asks[0]?.base).toBeUndefined();
    await until(() => o!.thread.running.length === 0 && !o!.busy && o!.thread.asks[0]!.runs.length === 2);
    // Both messages show in the ask's chat.
    expect($$(".turn .ask").map((x) => x.textContent)).toEqual(["Two ideas for the budget", "Tighter"]);
    await o!.show("", "r1");
    await until(() => o!.textarea.placeholder === "Ask for new takes");
    expect(more("[data-send]")).toBe("Makes new takes in ProjectCard");
    expect(off("[data-takes]")).toBe(false);
  });

  it("starts a new ask from the chat of an ask that made no take, and opens the new ask's chat", async () => {
    const s = twoAsks();
    s.entries.push(
      { id: "r3", at, who: "person", kind: "ask", text: "Describe the page" },
      { id: "r3", at, who: "agent", kind: "ask", text: "It is a list of projects." },
    );
    mount(s);
    o!.setAsk("r3");
    o!.setOpen(true);
    await until(() => $(".turn") !== null);
    expect($(".head h2")?.textContent).not.toBe("Asks");
    expect(o!.target()).toBe("");
    expect(o!.textarea.placeholder).toBe("Start a new ask");
    type("Redesign this page");
    await o!.send();
    await until(() => fake.asks.length === 1);
    expect(fake.asks[0]?.ask).toBeUndefined();
    await until(() => o!.askId !== "r3" && o!.askId !== "");
    expect($$(".turn .ask").map((x) => x.textContent)).toEqual(["Redesign this page"]);
  });

  it("opens an ask made on another page there first, and opens it after the load", async () => {
    localStorage.setItem("onsite:routes", JSON.stringify({ r1: "/elsewhere?tab=2" }));
    mount(twoAsks());
    o!.setOpen(true);
    await until(() => $("[data-ask='r1']") !== null);
    const assign = vi.fn();
    const real = window.location.assign;
    Object.defineProperty(window.location, "assign", { value: assign, configurable: true });
    try {
      $("[data-ask='r1'] .aopen")!.click();
      expect(assign).toHaveBeenCalledWith("/elsewhere?tab=2");
      expect(sessionStorage.getItem("onsite:openask")).toBe("r1");
    } finally {
      Object.defineProperty(window.location, "assign", { value: real, configurable: true });
      localStorage.removeItem("onsite:routes");
    }
    // The page loads: the ask opens, with its chat and its card.
    const s = structuredClone(fake.state);
    o!.destroy();
    fake.close();
    sessionStorage.setItem("onsite:open", "");
    mount(s);
    await until(() => o!.askId === "r1" && o!.open);
    expect(sessionStorage.getItem("onsite:openask")).toBeNull();
    await until(() => $("[data-takebar]")?.getAttribute("data-takebar") === "r1");
  });

  it("starts a new ask from an element in an ask's frame, and offers to refine that ask instead", async () => {
    mount(twoAsks());
    await until(() => o!.frames().length === 2 && $$(".box.frame").length === 2);
    altClick(budget());
    await until(() => $("[data-quick-refine]") !== null);
    expect($("[data-quick-refine]")?.textContent).toBe("Refine ProjectCard instead");
    $("[data-quick-refine]")!.click();
    expect(o!.quickAsk).toBe("r1");
    expect($("[data-qnear]")?.textContent).toBe("Refines ProjectCardNew ask instead");
    expect(o!.textarea.placeholder).toBe("Refine take 2");
    type("Calmer");
    await o!.send();
    await until(() => fake.asks.length === 1);
    expect(fake.asks[0]).toMatchObject({ message: "Calmer", ask: "r1" });
    // An element in no ask's frame starts a new ask, with no link.
    await until(() => !o!.busy);
    altClick(document.querySelector("main")!);
    await until(() => o!.quick);
    expect($("[data-qnear]")).toBeNull();
    type("Wider page");
    await o!.send();
    await until(() => fake.asks.length === 2);
    expect(fake.asks[1]?.ask).toBeUndefined();
    expect(fake.asks[1]?.title).toBe("Projects");
  });
});

describe("the quick chat", () => {
  const altClick = (el: Element) =>
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }));
  const budget = () => document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;

  it("finds the selection again by its stamp when React replaces the element, and keeps its text", async () => {
    mount();
    const old = budget();
    altClick(old);
    o!.textarea.value = "Make it bigger";
    o!.textarea.dispatchEvent(new Event("input"));
    // A write lands: React puts a new element with the same stamp in place of the selected one.
    const next = old.cloneNode(true) as HTMLElement;
    old.replaceWith(next);
    o!.layer.position();
    expect(o!.pins).toEqual([next]);
    expect(o!.quick).toBe(true);
    expect($("[data-quick] textarea")).toBe(o!.textarea);
    expect(o!.textarea.value).toBe("Make it bigger");
    // The element leaves for good: the selection keeps it, and finds it again when it comes back.
    const parent = next.parentElement!;
    next.remove();
    o!.layer.position();
    expect(o!.pins).toEqual([next]);
    expect(o!.quick).toBe(true);
    const back = next.cloneNode(true) as HTMLElement;
    parent.append(back);
    o!.layer.position();
    expect(o!.pins).toEqual([back]);
  });

  describe("on a list, where many elements share a stamp", () => {
    const ROW = "src/components/CustomerRow.tsx:15:5";
    const list = (...names: string[]) => {
      const ul = document.querySelector("ul") ?? document.body.appendChild(document.createElement("ul"));
      ul.innerHTML = names.map((n) => `<li data-onsite-src="${ROW}" data-onsite-comp="CustomerRow">${n}</li>`).join("");
    };
    const row = (name: string) => [...document.querySelectorAll("li")].find((li) => li.textContent === name)!;
    const pinned = () => $$(".box.pinned");

    it("never puts two selections on one element; each stays gone until its own list is back", () => {
      mount();
      list("Okafor", "Harbor", "Fjord", "Lumen");
      altClick(row("Fjord"));
      altClick(row("Lumen"));
      expect(pinned()).toHaveLength(2);
      // A filter leaves one row: both selections are gone, and neither takes it.
      list("Harbor");
      o!.layer.position();
      expect(o!.pins.filter((el) => el.isConnected)).toHaveLength(0);
      expect(o!.pins).toHaveLength(2);
      // Draws leave no outline behind: one per selection, hidden while gone.
      for (let i = 0; i < 5; i++) o!.layer.draw();
      expect(pinned()).toHaveLength(2);
      expect(pinned().every((b) => b.hidden)).toBe(true);
      // The chips stay.
      expect($$("[data-quick] .chip")).toHaveLength(2);
      // The list is back: each selection finds its own row.
      list("Okafor", "Harbor", "Fjord", "Lumen");
      o!.layer.position();
      expect(o!.pins).toEqual([row("Fjord"), row("Lumen")]);
      expect(pinned()).toHaveLength(2);
      // Left out, they leave nothing behind. The chip was drawn before the rows came back: it still names its selection.
      $('[data-quick] [aria-label="Leave out element 2"]')!.click();
      expect(o!.pins).toEqual([row("Fjord")]);
      expect(pinned()).toHaveLength(1);
      o!.togglePin(row("Fjord"));
      expect(pinned()).toHaveLength(0);
    });

    it("does not jump to another row when its row leaves, and follows its row when the list moves", () => {
      mount();
      list("Okafor", "Harbor", "Fjord", "Lumen");
      altClick(row("Fjord"));
      // A sort moves the row: React keeps the element. Its place follows.
      const fjord = row("Fjord");
      document.querySelector("ul")!.prepend(fjord);
      o!.layer.position();
      expect(o!.pins).toEqual([fjord]);
      // A filter that keeps as many rows but not this one: it stays gone.
      list("Quarry", "Tide", "Brightside", "Copperleaf");
      o!.layer.position();
      expect(o!.pins[0]!.isConnected).toBe(false);
      // The same rows in the same order: it is back on its own row, at the top.
      list("Fjord", "Okafor", "Harbor", "Lumen");
      o!.layer.position();
      expect(o!.pins).toEqual([row("Fjord")]);
    });

    it("follows the selection that still has an element; a new selection shows it with the focus (D2-5)", async () => {
      mount();
      list("Okafor", "Harbor", "Fjord");
      altClick(row("Harbor"));
      o!.textarea.value = "Make this bold";
      o!.textarea.dispatchEvent(new Event("input"));
      expect($("[data-quick]")!.style.visibility).toBe("");
      // The filter matches nothing: the quick chat hides, and its text keeps the focus for later.
      list();
      o!.layer.position();
      expect($("[data-quick]")!.style.visibility).toBe("hidden");
      // A new selection: the quick chat shows beside it, with the text and the focus.
      altClick(document.querySelector("h1")!);
      await sleep(0);
      expect($("[data-quick]")!.style.visibility).toBe("");
      expect(o!.shadow.activeElement).toBe(o!.textarea);
      expect(o!.textarea.value).toBe("Make this bold");
      expect(o!.pins).toHaveLength(2);
    });

    /** Leaves only the rows with these names, as a filter on a list keyed by id does: the rows that stay keep their elements. */
    const keepOnly = (...names: string[]) => {
      for (const li of [...document.querySelectorAll("li")]) if (!names.includes(li.textContent ?? "")) li.remove();
    };

    it("comes back after a filter that narrows the list to its row, then takes it away, then clears (D3-1)", () => {
      mount();
      list("Okafor", "Harbor", "Fjord", "Lumen");
      altClick(row("Okafor"));
      altClick(row("Fjord"));
      // Typed letter by letter: the list narrows, the selected rows stay, then go.
      keepOnly("Okafor", "Fjord");
      o!.layer.position();
      keepOnly("Fjord");
      o!.layer.position();
      expect(o!.pins.map((el) => el.isConnected)).toEqual([false, true]);
      keepOnly();
      o!.layer.position();
      // The filter clears: both are back, each on its own row.
      list("Okafor", "Harbor", "Fjord", "Lumen");
      o!.layer.position();
      expect(o!.pins).toEqual([row("Okafor"), row("Fjord")]);
      expect(pinned()).toHaveLength(2);
      // A second Alt-click on a row leaves it out: it adds no second selection.
      altClick(row("Okafor"));
      expect(o!.pins).toEqual([row("Fjord")]);
    });

    it("does not take the one other row of a list that a filter made that short (D3-3)", () => {
      mount();
      list("Okafor", "Harbor", "Fjord", "Lumen");
      altClick(row("Fjord"));
      keepOnly("Fjord");
      o!.layer.position();
      list("Harbor");
      o!.layer.position();
      expect(o!.pins[0]!.isConnected).toBe(false);
      list("Okafor", "Harbor", "Fjord", "Lumen");
      o!.layer.position();
      expect(o!.pins).toEqual([row("Fjord")]);
    });

    it("leaves an element that shows another item, as in a list keyed by index, until its own item is back (D3-2)", () => {
      mount();
      list("Okafor", "Harbor", "Fjord", "Lumen");
      const second = document.querySelectorAll("li")[1]!;
      altClick(second);
      const words = (...names: string[]) =>
        document.querySelectorAll("li").forEach((li, i) => {
          li.textContent = names[i]!;
        });
      // The next page: React keeps the elements and changes their words.
      words("Quarry", "Tide", "Brightside", "Copperleaf");
      o!.layer.position();
      expect(o!.pins[0]!.isConnected).toBe(false);
      expect($("[data-quick]")!.style.visibility).toBe("hidden");
      // An Alt-click on the element that shows Tide now is a new selection.
      altClick(second);
      expect(o!.pins).toHaveLength(2);
      altClick(second);
      expect(o!.pins).toHaveLength(1);
      // Back on the first page: the selection is back on its element.
      words("Okafor", "Harbor", "Fjord", "Lumen");
      o!.layer.position();
      expect(o!.pins).toEqual([second]);
      expect($("[data-quick]")!.style.visibility).toBe("");
    });

    it("keeps its element when only digits change in every row, such as a clock", () => {
      mount();
      list("Okafor 3s", "Harbor 3s", "Fjord 3s");
      const harbor = row("Harbor 3s");
      altClick(harbor);
      document.querySelectorAll("li").forEach((li) => {
        li.textContent = (li.textContent ?? "").replace("3s", "14s");
      });
      o!.layer.position();
      expect(o!.pins).toEqual([harbor]);
    });

    it("takes a gone selection back on an Alt-click on its own row, not a second selection", () => {
      mount();
      list("Okafor", "Harbor", "Fjord", "Lumen");
      altClick(row("Fjord"));
      keepOnly();
      o!.layer.position();
      // The list came back with one more row: the selection stays gone.
      list("Quarry", "Okafor", "Harbor", "Fjord", "Lumen");
      o!.layer.position();
      expect(o!.pins[0]!.isConnected).toBe(false);
      altClick(row("Fjord"));
      expect(o!.pins).toEqual([row("Fjord")]);
      expect(pinned()).toHaveLength(1);
    });
  });

  it("opens beside the element on an Alt-click with the panel closed, not the panel", async () => {
    mount();
    altClick(budget());
    expect(o!.open).toBe(false);
    expect(o!.quick).toBe(true);
    expect($("[data-panel]")).toBeNull();
    // One element and no comment: no tab and no chip; the label names the target.
    expect($("[data-quick] [data-tab]")).toBeNull();
    expect($$("[data-quick] .chip")).toHaveLength(0);
    expect(o!.textarea.getAttribute("aria-label")).toBe("Message to Onsite about ProjectCard");
    expect(more("[data-quick] [data-pin-comment]")).toBe("Pins on ProjectCard. It starts no run.");
    // The quick chat is the panel's composer: the same textarea, takes and Send.
    expect($("[data-quick] textarea")).toBe(o!.textarea);
    expect($("[data-quick] [data-takes]")).not.toBeNull();
    expect($("[data-quick] [data-send]")).not.toBeNull();
    expect(o!.textarea.placeholder).toBe("Say what to change");
    // No Open in the chat and no Close button: Esc, a click outside, ⌘⇧↵ and a double tap of Alt do that.
    expect($("[data-quick-expand]")).toBeNull();
    expect($("[data-quick-close]")).toBeNull();
    expect($$("[data-quick] button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Takes to make: 1",
      "Pin as comment",
      "Send",
    ]);
    await sleep(0);
    expect(o!.shadow.activeElement).toBe(o!.textarea);
  });

  it("adds and leaves out elements with more Alt-clicks, and closes with the last one", () => {
    mount();
    altClick(budget());
    altClick(document.querySelector("h1")!);
    // Two elements: their chips ride on the tab, each with an icon and an ×.
    expect($$("[data-quick] [data-tab] .chip")).toHaveLength(2);
    expect($("[data-quick] .chip svg")).not.toBeNull();
    expect(o!.textarea.getAttribute("aria-label")).toBe("Message to Onsite about ProjectCard and 1 more element");
    $('[data-quick] [aria-label="Leave out element 2"]')!.click();
    expect(o!.pins).toHaveLength(1);
    expect($("[data-quick] [data-tab]")).toBeNull();
    altClick(document.querySelector("h1")!);
    altClick(budget());
    altClick(document.querySelector("h1")!);
    expect(o!.quick).toBe(false);
    expect($("[data-quick]")).toBeNull();
  });

  it("docks the tab to the element's frame, and sits a small gap from it with no tab", () => {
    mount();
    altClick(budget());
    const card = () => $("[data-quick]")!;
    expect(card().dataset.side).toBeTruthy();
    expect(card().style.getPropertyValue("--tab-x")).toBe("0px");
    altClick(document.querySelector("h1")!);
    expect(card().querySelector("[data-tab]")).not.toBeNull();
    expect(card().style.getPropertyValue("--tab-x")).toBe("30px");
  });

  it("grows its text with the typing, up to a limit", () => {
    mount();
    altClick(budget());
    expect(o!.textarea.getAttribute("rows")).toBe("1");
    const tall = vi.spyOn(o!.textarea, "scrollHeight", "get").mockReturnValue(400);
    o!.textarea.value = "One\nTwo\nThree\nFour\nFive\nSix\nSeven";
    o!.textarea.dispatchEvent(new Event("input"));
    expect(o!.textarea.style.height).toBe("120px");
    tall.mockReturnValue(52);
    o!.textarea.dispatchEvent(new Event("input"));
    expect(o!.textarea.style.height).toBe("52px");
  });

  it("sends an ask from the card; the card closes and the frame takes over", async () => {
    mount();
    altClick(budget());
    o!.textarea.value = "Make the budget easier to read";
    o!.textarea.dispatchEvent(new Event("input"));
    o!.textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true }));
    await until(() => fake.state.entries.length > 0);
    expect(fake.state.entries[0]?.selection?.[0]?.src).toBe(PAGE_STAMPS.budget);
    await until(() => $("[data-quick]") === null);
    expect(o!.open).toBe(false);
    await until(() => $(".box.frame") !== null);
  });

  it("moves into the panel with the draft and the selection", () => {
    mount();
    altClick(budget());
    o!.textarea.value = "Bigger";
    o!.textarea.dispatchEvent(new Event("input"));
    o!.setCount(2);
    // ⌘⇧↵ in the text: the card has no button for it.
    o!.textarea.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", metaKey: true, shiftKey: true, bubbles: true }),
    );
    expect(o!.open).toBe(true);
    expect(o!.quick).toBe(false);
    expect($("[data-quick]")).toBeNull();
    expect($("[data-panel] textarea")).toBe(o!.textarea);
    expect(o!.textarea.value).toBe("Bigger");
    expect($$("[data-panel] .composer .chip")).toHaveLength(1);
    expect(o!.count).toBe(2);
  });

  it("closes on Escape and on a plain click on the page, which goes to the app; the draft stays", () => {
    mount();
    altClick(budget());
    o!.textarea.value = "Keep this";
    o!.textarea.dispatchEvent(new Event("input"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(o!.quick).toBe(false);
    expect(o!.pins).toHaveLength(0);
    altClick(budget());
    expect(o!.textarea.value).toBe("Keep this");
    const app = vi.fn();
    document.querySelector("h1")!.addEventListener("click", app);
    document.querySelector("h1")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(o!.quick).toBe(false);
    expect(app).toHaveBeenCalledTimes(1);
  });

  it("pins its text as a comment on ⌥↵; the card closes, and neither the panel nor the Alt view opens", async () => {
    mount();
    // A take, so the Alt view would have something to show.
    await fake.routes["POST ask"]({ message: "x", count: 1, context: { selection: [], page: o!.thread as never } });
    await until(() => o!.thread.takes.length === 1 && o!.thread.running.length === 0);
    const key = (type: string, init: KeyboardEventInit) =>
      o!.textarea.dispatchEvent(new KeyboardEvent(type, { bubbles: true, composed: true, cancelable: true, ...init }));
    const pinOnce = async (text: string) => {
      altClick(budget());
      await sleep(0);
      expect(o!.shadow.activeElement).toBe(o!.textarea);
      expect(named("[data-quick] [data-pin-comment]")).toBe("Pin as comment");
      o!.textarea.value = text;
      o!.textarea.dispatchEvent(new Event("input"));
      key("keydown", { key: "Alt", altKey: true });
      const enter = new KeyboardEvent("keydown", {
        key: "Enter",
        altKey: true,
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      o!.textarea.dispatchEvent(enter);
      // No new line goes into the text.
      expect(enter.defaultPrevented).toBe(true);
      key("keyup", { key: "Enter", altKey: true });
      key("keyup", { key: "Alt" });
      await until(() => !o!.busy && $("[data-quick]") === null);
    };
    // Twice in quick succession: two Alt presses must not count as a double tap.
    await pinOnce("Too loud");
    await pinOnce("Check the copy");
    expect(fake.state.comments.map((c) => [c.text, c.stamp.src])).toEqual([
      ["Too loud", PAGE_STAMPS.budget],
      ["Check the copy", PAGE_STAMPS.budget],
    ]);
    expect(o!.open).toBe(false);
    expect(o!.quick).toBe(false);
    expect(o!.pins).toHaveLength(0);
    expect(o!.textarea.value).toBe("");
    expect($(".toast")?.textContent).toBe("Comment 2 pinned · it starts no run");
    // The Alt view never showed, not even after its wait.
    await sleep(450);
    expect(o!.alt).toBe("off");
    expect($$(".altlabel")).toHaveLength(0);
    await until(() => $$(".cpin").length === 2);
  });

  it("hides the Alt view on ⌥↵ when Alt was held long enough to show it", async () => {
    mount();
    await fake.routes["POST ask"]({ message: "x", count: 1, context: { selection: [], page: o!.thread as never } });
    await until(() => o!.thread.takes.length === 1 && o!.thread.running.length === 0);
    altClick(budget());
    await sleep(0);
    o!.textarea.value = "Slow fingers";
    o!.textarea.dispatchEvent(new Event("input"));
    const init = { bubbles: true, composed: true, cancelable: true };
    o!.textarea.dispatchEvent(new KeyboardEvent("keydown", { ...init, key: "Alt", altKey: true }));
    // In the composer the Alt view waits longer than its usual 150 ms.
    await sleep(200);
    expect(o!.alt).toBe("off");
    await until(() => o!.alt === "held");
    o!.textarea.dispatchEvent(new KeyboardEvent("keydown", { ...init, key: "Enter", altKey: true }));
    expect(o!.alt).toBe("off");
    await until(() => fake.state.comments.length === 1);
    o!.textarea.dispatchEvent(new KeyboardEvent("keyup", { ...init, key: "Alt" }));
    expect(o!.open).toBe(false);
  });

  it("gives way to the panel on a double tap of Alt", async () => {
    mount();
    altClick(budget());
    const tap = () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt" }));
    };
    tap();
    tap();
    expect(o!.open).toBe(true);
    expect($("[data-quick]")).toBeNull();
    expect(o!.pins).toHaveLength(1);
  });
});

describe("the queue", () => {
  const altClick = (el: Element) =>
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }));
  const budget = () => document.querySelector<HTMLElement>(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!;
  const typeAndSend = async (text: string) => {
    o!.textarea.value = text;
    o!.textarea.dispatchEvent(new Event("input"));
    await o!.send();
  };

  it("queues an ask while a run works, frames its element, and starts it when the run ends", async () => {
    // Slow steps, so the first run still works when the second ask goes.
    mount(undefined, 150, { runsAtOnce: 1 });
    altClick(budget());
    await typeAndSend("Make the budget easier to read");
    await until(() => o!.thread.running.length > 0);
    const first = o!.thread.running[0];
    // A second ask from the quick chat while the first works: the button says Queue.
    altClick(document.querySelector("h1")!);
    o!.textarea.value = "A calmer heading";
    o!.textarea.dispatchEvent(new Event("input"));
    expect(named("[data-quick] [data-send]")).toBe("Queue");
    expect($("[data-quick] [data-stop]")).not.toBeNull();
    await o!.send();
    await until(() => (o!.thread.queue?.length ?? 0) === 1);
    const second = o!.thread.queue![0]!;
    expect($(".toast")?.textContent).toContain("Queued");
    // The queued element: a faint dashed frame, and a label with a dashed border that says it waits.
    await until(() => $(`[data-flabel="${second}"]`) !== null);
    expect($(`[data-flabel="${second}"]`)?.dataset.state).toBe("queued");
    expect($(`[data-flabel="${second}"]`)?.title).toBe("Projects, waits its turn");
    expect($$(`.box.frame.queued[data-frame="${second}"]`)).toHaveLength(1);
    expect($("[data-dock]")?.getAttribute("aria-label")).toContain("1 waiting");
    // The first run ends; the second starts on its own.
    await until(() => o!.thread.running.includes(second), 4000);
    expect(o!.thread.entries.some((e) => e.id === first && e.who === "agent")).toBe(true);
    expect(o!.thread.queue).toBeUndefined();
  });

  it("starts a second ask at once with two runs at once: Send stays, both replies stream, and Stop stops the newest", async () => {
    mount(undefined, 150);
    o!.setOpen(true);
    await until(() => o!.runsAtOnce === 2);
    o!.togglePin(budget());
    await typeAndSend("one");
    await until(() => o!.thread.running.length === 1);
    const first = o!.thread.running[0]!;
    // One run works, and a second is free. Back on the list of asks, the button still says Send, with Stop beside it.
    o!.showList();
    o!.togglePin(document.querySelector("h1")!);
    o!.textarea.value = "two";
    o!.textarea.dispatchEvent(new Event("input"));
    expect(named("[data-send]")).toBe("Send");
    expect($("[data-stop]")).not.toBeNull();
    await o!.send();
    await until(() => o!.thread.running.length === 2);
    const second = o!.thread.running[1]!;
    expect(o!.thread.queue).toBeUndefined();
    // Both runs are at work: each ask's chat has its own live reply.
    await until(() => (o!.live.get(first) ?? "") !== "" && (o!.live.get(second) ?? "") !== "", 4000);
    expect(o!.askId).toBe(second);
    expect($(`[data-live="${second}"]`)).not.toBeNull();
    expect($(`[data-live="${first}"]`)).toBeNull();
    o!.setAsk(first);
    o!.render();
    expect($(`[data-live="${first}"]`)).not.toBeNull();
    // The list of asks says that both work.
    o!.showList();
    expect($("[data-summary]")?.textContent).toBe("2 working");
    expect($$("[data-asks] .astate.working")).toHaveLength(2);
    // Now every run at once works: a third ask would wait.
    expect(named("[data-send]")).toBe("Queue");
    // Stop stops the newest run; the first goes on.
    $("[data-stop]")!.click();
    await until(() => o!.thread.running.length === 1);
    expect(o!.thread.running).toEqual([first]);
    expect(o!.thread.entries.find((e) => e.id === second && e.who === "agent")?.stopped).toBe(true);
    await o!.stop(first);
    await until(() => o!.thread.running.length === 0);
  });

  it("cancels an ask that waits from the list of asks and from its chat", async () => {
    mount(undefined, 150, { runsAtOnce: 1 });
    o!.setOpen(true);
    o!.togglePin(budget());
    await typeAndSend("one");
    await until(() => o!.thread.running.length > 0);
    o!.showList();
    o!.togglePin(document.querySelector("h1")!);
    await typeAndSend("two");
    o!.showList();
    o!.togglePin(budget());
    await typeAndSend("three");
    await until(() => (o!.thread.queue?.length ?? 0) === 2);
    const [two, three] = o!.thread.queue!;
    // The chat of the ask shows its place with Cancel.
    expect(o!.askId).toBe(three);
    expect($(`[data-run="${three}"] .status`)?.textContent).toContain("Queued · 2nd");
    // The list of asks shows each place with Cancel, and what the asks do.
    o!.showList();
    expect($("[data-summary]")?.textContent).toBe("1 working · 2 waiting");
    expect($(`[data-ask="${two}"] .astate`)?.textContent).toBe("Queued · next");
    $(`[data-ask="${two}"] [data-cancel]`)!.click();
    await until(() => o!.thread.queue?.length === 1);
    expect(o!.thread.entries.find((e) => e.id === two && e.who === "error")?.text).toContain("canceled");
    o!.setAsk(three!);
    o!.render();
    await until(() => $(`[data-run="${three}"] .status`)?.textContent?.includes("Queued · next") === true);
    $(`[data-cancel="${three}"]`)!.click();
    await until(() => o!.thread.queue === undefined);
  });

  it("says that a queued ask builds on the shown take of a finished run, and never on the working run's", async () => {
    const at = "2026-11-28T10:00:00Z";
    const s = emptyState();
    s.entries = [
      { id: "r1", at, who: "person", kind: "ask", text: "Bigger title" },
      { id: "r1", at, who: "agent", kind: "ask", text: "Done.", takes: [1] },
      { id: "r2", at, who: "person", kind: "ask", text: "Something long" },
    ];
    s.takes = [
      { id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [] },
      { id: "r2-1", no: 1, of: "r2", version: 1, line: "r2-1", state: "open", files: [] },
    ];
    s.shown = "r1-1";
    s.running = ["r2"];
    mount(s, 2, { runsAtOnce: 1 });
    o!.setOpen(true);
    await until(() => named("[data-send]") === "Queue");
    expect(o!.baseTake()?.id).toBe("r1-1");
    expect(more("[data-send]")).toBe("Waits its turn, and it builds on Take 1 · Bigger title");
    // The working run's take shows: a queued ask starts from the disk.
    await o!.show("r2-1");
    await until(() => o!.thread.shown === "r2-1" && !o!.busy);
    expect(o!.baseTake()).toBeUndefined();
    expect(more("[data-send]")).toContain("it starts when the run before it ends");
  });

  it("says in the disabled Queue's tooltip that the queue is full", async () => {
    const at = "2026-11-28T10:00:00Z";
    const s = emptyState();
    s.entries = ["r1", "r2", "r3", "r4"].map((id) => ({
      id,
      at,
      who: "person" as const,
      kind: "ask" as const,
      text: id,
    }));
    s.running = ["r1"];
    s.queue = ["r2", "r3", "r4"];
    mount(s, 2, { runsAtOnce: 1 });
    o!.setOpen(true);
    await until(() => named("[data-send]") === "Queue");
    o!.textarea.value = "One more";
    o!.textarea.dispatchEvent(new Event("input"));
    expect(off("[data-send]")).toBe(true);
    expect(more("[data-send]")).toBe("3 asks wait already. Send again when one starts.");
  });
});

describe("updates in place", () => {
  const at = "2026-12-02T10:00:00Z";
  const parts = () =>
    [".panel", ".panel .body", ".panel .composer", ".panel .tmsg .spin", ".panel .turn .ask", ".panel .sfold"].map($);
  /** The step lines of the open fold, not the fold line itself. */
  const steps = () => $$(".panel .steps .step:not(.fold)");

  it("keeps the panel, the thread, the composer, the spinner and the ask's text through a run step", async () => {
    const s = emptyState();
    s.entries = [
      {
        id: "r1",
        at,
        who: "person",
        kind: "ask",
        text: "Read the card",
        steps: [{ tool: "src_read", path: "src/components/ProjectCard.tsx" }],
      },
    ];
    s.running = ["r1"];
    mount(s);
    o!.setAsk("r1");
    o!.setOpen(true);
    await until(() => $(".panel [data-now] .spin") !== null);
    // With no live step yet, the one step line says the newest step.
    expect($(".panel [data-now]")?.textContent).toBe("Reading ProjectCard.tsx");
    o!.toggleSteps("r1");
    await until(() => steps().length === 1);
    const kept = parts();
    const text = $(".panel .turn .ask")!.firstChild;
    const field = o!.textarea.parentNode;
    const next = structuredClone(s);
    next.entries[0]!.steps!.push({ tool: "src_read", path: "src/data.ts" });
    next.seq = 5;
    hot.emit("onsite:state", next);
    await until(() => steps().length === 2);
    await until(() => $(".panel [data-now]")?.textContent === "Reading data.ts", 2000);
    expect(parts()).toEqual(kept);
    // A selection in the ask's text holds: its text node stays.
    expect($(".panel .turn .ask")!.firstChild).toBe(text);
    // The textarea never moves, so its focus, its caret and its height hold.
    expect(o!.textarea.parentNode).toBe(field);
    // A render never takes the fade-in off a line before it ends, and never puts it on a line again.
    o!.render();
    expect(steps().map((li) => li.classList.contains("in"))).toEqual([true, true]);
  });

  it("keeps a toast's pill and words through a render; a new toast gives the same pill new words", () => {
    mount();
    o!.showToast("Kept take 1");
    const pill = $("[data-dockpill]");
    const toast = $(".toast");
    o!.render();
    expect($("[data-dockpill]")).toBe(pill);
    expect($(".toast")).toBe(toast);
    o!.showToast("Take 2 skipped");
    expect($("[data-dockpill]")).toBe(pill);
    expect($(".toast")).not.toBe(toast);
    expect($(".toast")?.textContent).toContain("Take 2 skipped");
  });

  it("keeps the selection's outline when the hover moves", () => {
    mount();
    o!.togglePin(document.querySelector("h1")!);
    const box = $(".box.pinned");
    expect(box).not.toBeNull();
    o!.hover = document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`);
    o!.layer.draw();
    o!.hover = null;
    o!.layer.draw();
    expect($$(".box.pinned")).toEqual([box]);
  });

  it("keeps the Alt view's outlines and labels through a draw", () => {
    mount();
    o!.alt = "pinned";
    o!.altMarks = { shown: "", groups: [{ takes: ["r1-1"], stamps: [PAGE_STAMPS.budget], selectors: [] }] };
    o!.layer.draw();
    const box = $(".box.alt");
    const label = $(".altlabel");
    expect(label?.textContent).toContain("2 versions");
    o!.hover = document.querySelector("h1");
    o!.layer.draw();
    expect($$(".box.alt")).toEqual([box]);
    expect($$(".altlabel")).toEqual([label]);
    // Another set of takes is another group, with a label of its own.
    o!.altMarks = { shown: "", groups: [{ takes: ["r1-1", "r1-2"], stamps: [PAGE_STAMPS.budget], selectors: [] }] };
    o!.layer.draw();
    expect($$(".altlabel")).toHaveLength(1);
    expect($(".altlabel")).not.toBe(label);
    expect($(".altlabel")?.textContent).toContain("3 versions");
  });
});

describe("a render never turns one button into another", () => {
  const at = "2026-12-02T10:00:00Z";
  const type = (text: string) => {
    o!.textarea.value = text;
    o!.textarea.dispatchEvent(new Event("input"));
  };
  const focused = () => o!.shadow.activeElement;
  const stopped = () => fake.state.entries.some((e) => e.who === "agent" && e.stopped);

  it("makes Stop and Queue new nodes after Send, and gives the focus to Queue, never to Stop", async () => {
    mount(undefined, 2, { runsAtOnce: 1 });
    fake.hold("after-read");
    o!.setOpen(true);
    // The open panel puts the focus on the textarea a moment later.
    await until(() => focused() === o!.textarea);
    type("Bigger heading");
    const send = $("[data-panel] [data-send]")!;
    send.focus();
    send.click();
    await until(() => fake.waitsAt("after-read") && named("[data-panel] [data-send]") === "Queue" && !o!.busy);
    const stop = $("[data-panel] [data-stop]");
    const queue = $("[data-panel] [data-send]");
    expect(send.isConnected).toBe(false);
    expect(stop).not.toBeNull();
    expect(stop).not.toBe(send);
    expect(queue).not.toBe(send);
    expect(queue?.dataset.key).toBe("queue");
    expect(focused()).toBe(queue);
    // One more Enter or Space presses Queue: with no draft it cannot act, and the run goes on.
    (focused() as HTMLElement).click();
    await sleep(30);
    expect(o!.thread.running).not.toEqual([]);
    expect(stopped()).toBe(false);
  });

  it("keeps the focus on Queue when a queued ask starts, and gives a Stop with the focus to the textarea", async () => {
    mount(undefined, 2, { runsAtOnce: 1 });
    fake.hold("after-read");
    o!.setOpen(true);
    type("one");
    await o!.send();
    await until(() => fake.waitsAt("after-read"));
    const first = o!.thread.running[0];
    type("two");
    const queue = $("[data-panel] [data-send]")!;
    queue.focus();
    queue.click();
    await until(() => (o!.thread.queue?.length ?? 0) === 1 && !o!.busy);
    expect(focused()).toBe(queue);
    // The run ends and the queued ask starts: Queue stays, with the focus.
    fake.release("after-read");
    fake.hold("after-read");
    await until(() => fake.waitsAt("after-read") && !o!.thread.running.includes(first!));
    expect(focused()?.getAttribute("aria-label")).toBe("Queue");
    // Stop has the focus when that run ends and the next queued ask starts: the next Stop is a new node.
    type("three");
    await o!.send();
    await until(() => (o!.thread.queue?.length ?? 0) === 1 && !o!.busy);
    const second = o!.thread.running[0];
    const stop = $("[data-panel] [data-stop]")!;
    stop.focus();
    fake.release("after-read");
    fake.hold("after-read");
    await until(() => fake.waitsAt("after-read") && !o!.thread.running.includes(second!));
    expect($("[data-panel] [data-stop]")).not.toBe(stop);
    expect(focused()).toBe(o!.textarea);
    expect(stopped()).toBe(false);
  });

  it("keeps the focus on ✓ in the card when the card's take changes", async () => {
    const s = emptyState();
    s.entries = [
      { id: "r1", at, who: "person", kind: "takes", text: "Two ideas" },
      { id: "r1", at, who: "agent", kind: "takes", text: "Done.", takes: [1, 2] },
    ];
    s.takes = [
      { id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [] },
      { id: "r1-2", no: 2, of: "r1", version: 1, line: "r1-2", state: "open", files: [] },
    ];
    s.shown = "r1-1";
    s.showing = ["r1-1"];
    mount(s);
    await until(() => o!.frames().length === 1);
    o!.selectAsk("r1");
    await until(() => $("[data-takebar] [data-keep]") !== null);
    const keep = $("[data-takebar] [data-keep]")!;
    keep.focus();
    await o!.show("r1-2");
    await until(() => $("[data-takebar] [data-keep]")?.getAttribute("aria-label") === "Keep take 2");
    expect($("[data-takebar] [data-keep]")).toBe(keep);
    expect(focused()).toBe(keep);
  });

  it("has no sibling controls without a key that share a tag and a first class, in any view", async () => {
    const s = emptyState();
    const comment = (id: string, text: string) => ({
      id,
      at,
      text,
      stamp: { src: PAGE_STAMPS.budget },
      file: "src/components/ProjectCard.tsx",
      line: 21,
      take: "r1-1",
      takeNo: 1,
      resolved: false,
    });
    s.entries = [
      {
        id: "r1",
        at,
        who: "person",
        kind: "takes",
        text: "Two ideas",
        steps: [{ tool: "src_read", path: "src/components/ProjectCard.tsx" }],
      },
      { id: "r1", at, who: "agent", kind: "takes", text: "Done.", takes: [1, 2] },
      { id: "r2", at, who: "person", kind: "ask", text: "Bigger heading" },
      { id: "r2", at, who: "agent", kind: "ask", text: "Done.", takes: [1] },
      { id: "r3", at, who: "person", kind: "ask", text: "Works now" },
      { id: "r4", at, who: "person", kind: "ask", text: "Waits" },
    ];
    s.takes = [
      { id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [] },
      { id: "r1-2", no: 2, of: "r1", version: 1, line: "r1-2", state: "open", files: [] },
      { id: "r2-1", no: 1, of: "r2", version: 1, line: "r2-1", state: "open", files: [] },
    ];
    s.shown = "r1-2";
    s.running = ["r3"];
    s.queue = ["r4"];
    s.comments = [comment("m1", "Too tight"), comment("m2", "Too loud")];
    mount(s);
    o!.setOpen(true);
    // The list of asks.
    await until(() => $$("[data-asks] [data-ask]").length === 4);
    expect(twins($(".panel")!)).toEqual([]);
    // An ask's chat, with its refine chip, and its take bar with the list of versions.
    o!.setAsk("r1");
    o!.togglePin(document.querySelector("h1")!);
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!);
    o!.chooseComment("m1");
    o!.toggleSteps("r1");
    await until(() => $(".panel .head .hback") !== null && $$(".panel .chip").length === 4);
    expect(twins($(".panel")!)).toEqual([]);
    o!.selectAsk("r1");
    o!.versionList = true;
    await until(() => $("[data-takebar] [data-take-tab]") !== null);
    expect(twins($(".panel")!)).toEqual([]);
    o!.setTab("changes");
    await until(() => $$(".panel .group").length > 1 && $(".panel .comment") !== null);
    o!.toggleFile("src/components/ProjectCard.tsx");
    await o!.openDiff("src/components/ProjectCard.tsx", "r1-1");
    await until(() => $(".panel pre.diff") !== null);
    expect(twins($(".panel")!)).toEqual([]);
    o!.setTab("export");
    await until(() => $$('[aria-label="Takes to export"] button').length === 3 && $(".panel .check") !== null);
    expect(twins($(".panel")!)).toEqual([]);
    // The quick chat, while a run works: the heading goes out of the selection, and the chat opens on the budget.
    o!.setOpen(false);
    o!.togglePin(document.querySelector("h1")!);
    await until(() => $("[data-quick] [data-stop]") !== null);
    expect(twins($("[data-quick]")!)).toEqual([]);
    // The versions menu of the Alt view.
    o!.alt = "pinned";
    o!.altMarks = { shown: "", groups: [{ takes: ["r1-1", "r1-2"], stamps: [PAGE_STAMPS.budget], selectors: [] }] };
    o!.layer.draw();
    $(".altlabel")!.click();
    const versions = $('[role=menu][aria-label="Versions"]');
    expect(versions?.querySelectorAll("[role=menuitemradio]")).toHaveLength(3);
    expect(twins(versions!)).toEqual([]);
  });
});

describe("the toast grows out of the dock", () => {
  const pill = () => $("[data-dockpill]");
  const dock = () => $("[data-dock]")!;
  const marked = () => o!.mover.hasAttribute("data-pill");
  const pointer = (el: Element, type: string, x = 0, y = 0) =>
    el.dispatchEvent(
      new PointerEvent(type, { clientX: x, clientY: y, button: 0, pointerId: 7, pointerType: "mouse", bubbles: true }),
    );

  it("lies under the dock as a pill that holds the words, and the dock drops its circle", () => {
    mount();
    o!.showToast("Kept take 1", "c1" as ChangeId);
    const p = pill()!;
    // Under the dock: the dock comes after it, so the logo is on top, at the pill's end.
    expect(p.nextElementSibling).toBe(dock());
    expect(p.dataset.side).toBe("left");
    expect(marked()).toBe(true);
    const words = p.querySelector(".toast")!;
    expect(words.getAttribute("role")).toBe("status");
    expect(words.textContent).toBe("Kept take 1Undo");
    // Not at the bottom centre: that is the toast while the icon is hidden.
    expect($("[data-toast] > .toast")).toBeNull();
    // The badge and the ⋯ hide by the mover's mark; the dock keeps no circle of its own.
    expect(css).toContain(".mover[data-pill] > .dock .badge { visibility: hidden; }");
    expect(css).toContain(".mover[data-pill] > .dockmore { opacity: 0; visibility: hidden;");
    expect(css).toContain(".mover[data-pill] > .dock { background-color: transparent; border-color: transparent;");
  });

  it("grows to the right at a left or centre anchor", async () => {
    sessionStorage.setItem("onsite:dock", "bottom-center");
    mount();
    o!.showToast("Saved");
    expect(pill()!.dataset.side).toBe("right");
    expect(pill()!.style.left).toBe(dock().style.left);
  });

  it("does the dock's click on a click of its logo, and Undo on the pill undoes the change", () => {
    mount();
    const undo = vi.spyOn(o!, "undo").mockResolvedValue();
    o!.showToast("Kept take 1", "c1" as ChangeId);
    // The logo at the pill's end is the dock itself.
    dock().click();
    expect(o!.open).toBe(true);
    expect(pill()).not.toBeNull();
    pill()!.querySelector<HTMLElement>(".toast button")!.click();
    expect(undo).toHaveBeenCalledWith("c1");
  });

  it("folds back and goes when its time is over, and the dock is round again", async () => {
    mount(undefined, 2, { toastMs: 60 });
    o!.showToast("Saved");
    await until(() => o!.toast === null);
    // It folds first: the pill stays until the fold ends.
    expect(pill()).not.toBeNull();
    await until(() => pill() === null);
    expect(marked()).toBe(false);
  });

  it("stays while the pointer is on it or on the logo, and goes after the pointer leaves", async () => {
    mount(undefined, 2, { toastMs: 60 });
    o!.showToast("Saved");
    const move = (from: Element | null, to: Element) => {
      from?.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: to }));
      to.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, relatedTarget: from }));
    };
    move(document.body, pill()!.querySelector(".toast")!);
    await sleep(150);
    expect(o!.toast?.text).toBe("Saved");
    // From the pill to the logo: the dock holds it too.
    move(pill()!.querySelector(".toast"), dock());
    await sleep(150);
    expect(o!.toast?.text).toBe("Saved");
    move(dock(), document.body);
    await until(() => o!.toast === null);
  });

  it("stays while the focus is in it, and goes after the focus leaves", async () => {
    mount(undefined, 2, { toastMs: 60 });
    o!.showToast("Kept take 1", "c1" as ChangeId);
    const undo = pill()!.querySelector<HTMLElement>(".toast button")!;
    undo.focus();
    await sleep(150);
    expect(o!.toast?.text).toBe("Kept take 1");
    undo.blur();
    await until(() => o!.toast === null);
  });

  it("never shows the dock's tooltip over the pill", () => {
    mount();
    o!.showToast("Saved");
    dock().focus();
    expect($("[data-tip]")!.hidden).toBe(true);
    o!.setTip(true);
    expect($("[data-tip]")!.hidden).toBe(true);
  });

  it("goes at once when a drag of the dock starts, and grows again at the new anchor after the snap", async () => {
    mount();
    await sleep(20);
    o!.showToast("Saved");
    expect(pill()!.dataset.side).toBe("left");
    pointer(dock(), "pointerdown", 970, 720);
    pointer(dock(), "pointermove", 600, 700);
    expect(pill()).toBeNull();
    expect(marked()).toBe(false);
    pointer(dock(), "pointermove", 40, innerHeight - 40);
    pointer(dock(), "pointerup", 40, innerHeight - 40);
    expect(o!.anchor).toBe("bottom-left");
    await until(() => pill() !== null);
    expect(pill()!.dataset.side).toBe("right");
    expect(pill()!.querySelector(".toast")?.textContent).toBe("Saved");
  });

  it("shows as before at the bottom centre while the icon is hidden", () => {
    mount();
    o!.showToast("Saved");
    expect(pill()).not.toBeNull();
    o!.hidden = true;
    o!.render();
    expect(pill()).toBeNull();
    expect(marked()).toBe(false);
    expect($("[data-toast] > .toast")?.textContent).toBe("Saved");
  });
});
