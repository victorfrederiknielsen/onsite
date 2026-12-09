// @vitest-environment happy-dom
// The menu on the Onsite button, against the fake server.
import type { Prefs, ThreadState, WsEventName, WsEvents } from "@onsite/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { httpClient } from "../src/client.ts";
import { MODELS } from "../src/menu.ts";
import { Overlay } from "../src/overlay.ts";
import { emptyState, FAKE_PRESET, FAKE_SKILLS, FakeHot, FakeOnsite, fakeFetch, PAGE_STAMPS } from "./fake-server.ts";

const until = async (f: () => boolean, ms = 3000) => {
  for (let t = 0; t < ms && !f(); t += 5) await new Promise((r) => setTimeout(r, 5));
  if (!f()) throw new Error("timed out");
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAGE = `
  <main data-onsite-src="src/pages/Projects.tsx:12:5" data-onsite-comp="Projects">
    <h1 data-onsite-src="${PAGE_STAMPS.title}" data-onsite-comp="Projects">Projects</h1>
    <div data-onsite-src="${PAGE_STAMPS.budget}" data-onsite-comp="ProjectCard">Budget €42,000</div>
  </main>`;

let o: Overlay | null = null;
let fake: FakeOnsite;
let hot: FakeHot;
/** How long the fake server takes to answer an export, so a test can act while Export waits. */
let exportWait = 0;

async function mount(prefs?: Partial<Prefs>, initial?: ThreadState) {
  hot = new FakeHot();
  fake = new FakeOnsite(
    <E extends WsEventName>(event: E, data: WsEvents[E]) => queueMicrotask(() => hot.emit(event, data)),
    2,
    initial,
  );
  if (prefs) fake.prefs = { ...fake.prefs, ...prefs };
  const answer = fakeFetch(fake);
  const fetch: typeof answer = async (input, init) => {
    if (String(input).includes("export")) await sleep(exportWait);
    return answer(input, init);
  };
  o = new Overlay({ client: httpClient({ fetch }), hot, updateWait: 20 });
  // The prefs load once the hot context resolves.
  await sleep(30);
  return o;
}

const $ = (sel: string) => o!.shadow.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...o!.shadow.querySelectorAll<HTMLElement>(sel)];
const menu = () => $("[data-menu]")!;
const item = (text: string) => $$("[data-menu] .mitem").find((b) => b.textContent?.includes(text));
const inMenu = (text: string) => $$("[data-menu] button").find((b) => b.textContent?.trim() === text);
const key = (k: string, target: Element = o!.shadow.activeElement ?? o!.host) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));
const rightClick = () =>
  $("[data-dock]")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, composed: true, cancelable: true }));
const openMenu = async () => {
  rightClick();
  await until(() => !menu().hidden);
};
const section = async (name: string) => {
  item(name)!.click();
  await until(() => menu().getAttribute("aria-label") === name);
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  document.body.innerHTML = PAGE;
  exportWait = 0;
});
afterEach(() => {
  o?.destroy();
  o = null;
  fake.close();
});

describe("the menu on the Onsite button", () => {
  it("opens on a right-click of the dock or on its ⋯ button; a plain click still opens the chat", async () => {
    await mount();
    expect(menu().hidden).toBe(true);
    const ev = new MouseEvent("contextmenu", { bubbles: true, composed: true, cancelable: true });
    $("[data-dock]")!.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(menu().hidden).toBe(false);
    expect(menu().getAttribute("role")).toBe("menu");
    expect($$("[data-menu] .mitem").map((b) => b.querySelector(".grow")?.textContent)).toEqual([
      "Changes",
      "Export",
      "Side by side",
      "Skills",
      "Presets",
      "Settings",
      "Hide Onsite",
      "Hide icon",
    ]);
    // The first item takes the focus.
    expect(o!.shadow.activeElement?.textContent).toContain("Changes");
    // A click on the dock closes the menu and opens nothing.
    $("[data-dock]")!.click();
    expect(menu().hidden).toBe(true);
    expect(o!.open).toBe(false);
    $("[data-dockmore]")!.click();
    expect(menu().hidden).toBe(false);
    $("[data-dockmore]")!.click();
    expect(menu().hidden).toBe(true);
    $("[data-dock]")!.click();
    expect(o!.open).toBe(true);
  });

  it("opens Changes and Export in the panel", async () => {
    await mount();
    await openMenu();
    item("Export")!.click();
    expect(menu().hidden).toBe(true);
    // The prompt loads first, so the Export view opens at its final height.
    await until(() => o!.open);
    expect(o!.tab).toBe("export");
    expect($("[data-panel] .prompt")?.textContent).not.toBe("Building the prompt…");
    // The panel's header has a ⋯ too. The menu opens over the panel, and the panel stays open.
    const panel = $("[data-panel]");
    $("[data-panel] [data-menu-button]")!.click();
    expect(menu().hidden).toBe(false);
    expect(menu().hasAttribute("data-over")).toBe(true);
    expect(o!.open).toBe(true);
    expect($("[data-panel]")).toBe(panel);
    // Changes opens in the same panel, over the thread: no new panel, so no new entrance.
    item("Changes")!.click();
    expect(o!.tab).toBe("changes");
    expect(menu().hidden).toBe(true);
    expect($("[data-panel]")).toBe(panel);
  });

  it("drops Export when the person presses Escape, a key or clicks while its prompt loads", async () => {
    await mount();
    exportWait = 120;
    o!.setOpen(true);
    const panel = $("[data-panel]");
    // Escape: the menu is closed already, so it only drops the Export. The panel stays on the thread.
    $("[data-panel] [data-menu-button]")!.click();
    item("Export")!.click();
    expect(menu().hidden).toBe(true);
    key("Escape", document.body);
    await sleep(200);
    expect(o!.tab).toBe("thread");
    expect(o!.open).toBe(true);
    expect($("[data-panel]")).toBe(panel);
    // A click anywhere, and a key other than Shift, Control, Alt or Meta, do the same.
    $("[data-panel] [data-menu-button]")!.click();
    item("Export")!.click();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await sleep(200);
    expect(o!.tab).toBe("thread");
    $("[data-panel] [data-menu-button]")!.click();
    item("Export")!.click();
    key("a", document.body);
    await sleep(200);
    expect(o!.tab).toBe("thread");
    // Shift alone is no action: Export opens when its prompt is there.
    $("[data-panel] [data-menu-button]")!.click();
    item("Export")!.click();
    key("Shift", document.body);
    await until(() => o!.tab === "export");
    expect($("[data-panel] .prompt")?.textContent).not.toBe("Building the prompt…");
    // The Export view loads its prompt again a moment later: let that end before the overlay goes.
    await sleep(400);
  });

  it("opens over the open panel; Escape closes only the menu, and closing the panel closes the menu", async () => {
    await mount();
    o!.setOpen(true);
    const more = $("[data-panel] [data-menu-button]")!;
    more.click();
    expect(menu().hidden).toBe(false);
    expect(menu().hasAttribute("data-over")).toBe(true);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    key("Escape");
    expect(menu().hidden).toBe(true);
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(o!.open).toBe(true);
    // The focus goes back to the ⋯ that opened the menu, not to the dock.
    expect(o!.shadow.activeElement).toBe(more);
    // A right-click on the dock opens the menu over the open panel too.
    await openMenu();
    expect(menu().hasAttribute("data-over")).toBe(true);
    expect(o!.open).toBe(true);
    o!.setOpen(false);
    expect(menu().hidden).toBe(true);
    // With the panel closed, the menu sits beside the dock again.
    await openMenu();
    expect(menu().hasAttribute("data-over")).toBe(false);
    expect(menu().style.bottom).toBe(`${24 + 48 + 8}px`);
  });

  it("counts the changes on its Changes item, where the panel's tab counted them", async () => {
    await mount();
    await openMenu();
    await sleep(20);
    expect(item("Changes")!.querySelector(".mhint")).toBeNull();
    o!.menu.close();
    const s = emptyState();
    const at = "2026-12-01T10:00:00Z";
    s.entries = [
      { id: "r1", at, who: "person", kind: "ask", text: "Bigger heading" },
      { id: "r1", at, who: "agent", kind: "ask", text: "Done.", takes: [1] },
    ];
    s.takes = [{ id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [] }];
    fake.state = s;
    // The panel is closed, so the menu reads the changes itself: three files.
    await openMenu();
    await until(() => item("Changes")!.querySelector(".mhint")?.textContent === "3");
  });

  it("moves with the arrow keys, opens a section with Right, and goes back and closes with Escape", async () => {
    await mount();
    await openMenu();
    key("ArrowDown");
    expect(o!.shadow.activeElement?.textContent).toContain("Export");
    key("ArrowDown");
    expect(o!.shadow.activeElement?.textContent).toContain("Side by side");
    key("ArrowDown");
    expect(o!.shadow.activeElement?.textContent).toContain("Skills");
    key("ArrowRight");
    await until(() => menu().getAttribute("aria-label") === "Skills");
    expect(menu().getAttribute("role")).toBe("dialog");
    expect(o!.shadow.activeElement?.getAttribute("aria-label")).toBe("Back to the menu");
    key("Escape");
    await until(() => menu().getAttribute("role") === "menu");
    // The focus goes back to the section's item.
    expect(o!.shadow.activeElement?.textContent).toContain("Skills");
    key("End");
    expect(o!.shadow.activeElement?.textContent).toContain("Hide icon");
    key("Home");
    expect(o!.shadow.activeElement?.textContent).toContain("Changes");
    key("Escape");
    expect(menu().hidden).toBe(true);
    expect(o!.shadow.activeElement?.hasAttribute("data-dock")).toBe(true);
  });

  it("closes on a press outside it", async () => {
    await mount();
    await openMenu();
    document.querySelector("h1")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, composed: true }));
    expect(menu().hidden).toBe(true);
  });

  it("lists the skills by source, and saves a switch in Prefs.skills", async () => {
    await mount();
    await openMenu();
    await section("Skills");
    await until(() => $$("[data-menu] .switch").length === FAKE_SKILLS.length);
    const groups = $$("[data-menu] .mgroup h3").map((g) => g.firstChild?.textContent);
    expect(groups).toEqual(["This project", "Your own"]);
    const switches = $$("[data-menu] .switch");
    expect(switches.map((s) => s.getAttribute("aria-checked"))).toEqual(["true", "true", "false"]);
    expect(menu().textContent).toContain(FAKE_SKILLS[0]!.description);
    switches[2]!.focus();
    switches[2]!.click();
    await until(() => fake.prefs.skills?.["user:frontend-design"] === true);
    expect($$("[data-menu] .switch")[2]?.getAttribute("aria-checked")).toBe("true");
    // The focus stays on the switch after the draw.
    expect(o!.shadow.activeElement?.getAttribute("data-mkey")).toBe("skill:user:frontend-design");
    $$("[data-menu] .switch")[0]!.click();
    await until(() => fake.prefs.skills?.["project:ledgerly-design"] === false);
  });

  it("runs a preset on the selection, as an ask with its message and count", async () => {
    await mount({ takes: 3 });
    o!.togglePin(document.querySelector(`[data-onsite-src="${PAGE_STAMPS.budget}"]`)!);
    await openMenu();
    await section("Presets");
    await until(() => $$("[data-menu] .mrun").length > 1);
    expect(menu().textContent).toContain("the 1 selected element");
    $(`[data-mkey="preset:${FAKE_PRESET.id}"]`)!.click();
    await until(() => fake.state.entries.length > 0 && o!.pins.length === 0);
    const ask = fake.state.entries[0]!;
    expect(ask.text).toBe(FAKE_PRESET.message);
    expect(ask.kind).toBe("takes");
    expect(ask.selection?.[0]?.src).toBe(PAGE_STAMPS.budget);
    expect(menu().hidden).toBe(true);
    expect(o!.open).toBe(true);
    // The panel shows the new ask's chat. Back on the list of asks, a built-in preset without a count starts a
    // new ask with the default takes.
    expect(o!.askId).toBe(fake.state.entries[0]!.id);
    await until(() => fake.state.running.length === 0);
    o!.showList();
    await openMenu();
    await section("Presets");
    await until(() => $$("[data-menu] .mrun").length > 1);
    $$("[data-menu] .mrun")[0]!.click();
    await until(() => fake.state.entries.filter((e) => e.who === "person").length === 2);
    await until(() => fake.state.takes.length >= 2 + 3);
  });

  it("makes, edits and deletes a project preset; the built-in ones have no edit", async () => {
    await mount();
    await openMenu();
    await section("Presets");
    await until(() => $$("[data-menu] .mrun").length > 1);
    expect($$('[data-menu] [data-mkey^="edit:builtin"]')).toHaveLength(0);
    inMenu("New preset")!.click();
    const form = () => $("[data-menu] form") as HTMLFormElement;
    (form().elements.namedItem("name") as HTMLInputElement).value = "Match the header";
    (form().elements.namedItem("message") as HTMLTextAreaElement).value = "Match the header's spacing.";
    // Choosing a count draws again and keeps the typed text.
    $('[data-menu] [data-mkey="count:2"]')!.click();
    expect((form().elements.namedItem("name") as HTMLInputElement).value).toBe("Match the header");
    form().requestSubmit();
    await until(() => fake.presets.length === 2);
    expect(fake.presets[1]).toMatchObject({
      name: "Match the header",
      message: "Match the header's spacing.",
      count: 2,
    });
    const id = fake.presets[1]!.id;
    await until(() => $(`[data-mkey="preset:${id}"]`) !== null);

    $(`[data-mkey="edit:${id}"]`)!.click();
    (form().elements.namedItem("name") as HTMLInputElement).value = "Match the page header";
    $('[data-menu] [data-mkey="count:default"]')!.click();
    form().requestSubmit();
    await until(() => fake.presets[1]?.name === "Match the page header");
    expect(fake.presets[1]?.count).toBeUndefined();

    // Delete asks once more.
    await until(() => $(`[data-mkey="delete:${id}"]`) !== null);
    $(`[data-mkey="delete:${id}"]`)!.click();
    expect(fake.presets).toHaveLength(2);
    expect($(`[data-mkey="delete:${id}"]`)?.textContent).toBe("Delete?");
    $(`[data-mkey="delete:${id}"]`)!.click();
    await until(() => fake.presets.length === 1);
    await until(() => $(`[data-mkey="preset:${id}"]`) === null);
  });

  it("shows a refused preset save as a toast and keeps the form", async () => {
    await mount();
    await openMenu();
    await section("Presets");
    await until(() => $$("[data-menu] .mrun").length > 1);
    inMenu("New preset")!.click();
    const form = $("[data-menu] form") as HTMLFormElement;
    // Blank after trimming: the browser's check lets it through, and the server refuses it.
    (form.elements.namedItem("name") as HTMLInputElement).value = "   ";
    (form.elements.namedItem("message") as HTMLTextAreaElement).value = "Something";
    form.requestSubmit();
    await until(() => $(".toast") !== null);
    expect($(".toast")?.textContent).toContain("name");
    expect($("[data-menu] form")).not.toBeNull();
  });

  it("sets the model, the default takes, the scheme and the dock, and shows the version and folders", async () => {
    await mount();
    await openMenu();
    await section("Settings");
    await until(() => menu().textContent?.includes("Next runs use claude-sonnet-5-5") === true);
    expect(menu().querySelector(".minfo")?.textContent).toContain("0.1.0");
    expect(menu().querySelector(".minfo")?.textContent).toContain("src");
    const select = $("[data-menu] select") as HTMLSelectElement;
    expect([...select.options].map((x) => x.value)).toEqual(["", ...MODELS]);
    expect(select.options[0]?.textContent).toBe("Plugin default · claude-sonnet-5-5");
    select.value = "claude-opus-5-5";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => fake.prefs.model === "claude-opus-5-5");
    await until(() => menu().textContent?.includes("Next runs use claude-opus-5-5") === true);
    // Back to the plugin's default: the field is removed.
    (menu().querySelector("select") as HTMLSelectElement).value = "";
    menu()
      .querySelector("select")!
      .dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => fake.prefs.model === undefined);

    $('[data-menu] [data-mkey="set:Default takes:2"]')!.click();
    await until(() => fake.prefs.takes === 2 && o!.count === 2);
    expect(o!.takes).toBe(2);

    $('[data-menu] [data-mkey="set:Scheme:dark"]')!.click();
    await until(() => fake.prefs.scheme === "dark");
    expect(o!.host.dataset.scheme).toBe("dark");

    $('[data-menu] [data-mkey="set:dock:top-left"]')!.click();
    expect(o!.saved).toBe("top-left");
    await until(() => fake.prefs.dock === "top-left");
    expect($('[data-menu] [data-mkey="set:dock:top-left"]')?.getAttribute("aria-pressed")).toBe("true");
  });

  it("saves the runs at once, 2 by default, and a second ask then waits only with 1", async () => {
    const one = emptyState();
    one.entries = [{ id: "r1", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Hi", steps: [] }];
    one.running = ["r1"];
    await mount(undefined, one);
    await openMenu();
    await section("Settings");
    const group = () => $('[data-menu] [aria-label="Runs at once"]')!;
    const pressed = () => group().querySelector('[aria-pressed="true"]')?.textContent;
    expect([...group().querySelectorAll("button")].map((b) => b.textContent)).toEqual(["1", "2", "3"]);
    expect(pressed()).toBe("2");
    expect(group().closest(".mset")?.querySelector(".mhint")?.textContent).toBe(
      "How many asks the agent works on at the same time. More asks wait in the queue.",
    );
    // Two at once and one works: a new ask starts at once.
    expect(o!.wouldQueue()).toBe(false);
    $('[data-menu] [data-mkey="set:Runs at once:1"]')!.click();
    await until(() => fake.prefs.runsAtOnce === 1 && o!.runsAtOnce === 1);
    expect(pressed()).toBe("1");
    expect(o!.wouldQueue()).toBe(true);
  });

  it("saves the design base, Off by default, and says what it does", async () => {
    await mount();
    await openMenu();
    await section("Settings");
    const pick = () => $("[data-menu] #os-design-base") as HTMLSelectElement;
    const hint = () => pick().parentElement!.querySelector(".mhint")!.textContent ?? "";
    expect(pick().closest(".mset")?.querySelector("label")?.textContent).toBe("Design base");
    expect([...pick().options].map((x) => x.textContent)).toEqual([
      "Off",
      "shadcn/ui + Lucide",
      "Radix Themes + Radix Icons",
      "Material 3 + Material Symbols",
    ]);
    expect(pick().value).toBe("");
    expect(hint()).toContain("Off follows the app's own look.");

    pick().value = "shadcn";
    pick().dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => fake.prefs.designBase === "shadcn" && o!.designBase === "shadcn");
    await until(() => hint().includes("New asks follow shadcn/ui + Lucide."));
    expect(hint()).toContain("Onsite adds no packages.");
    expect(pick().value).toBe("shadcn");
    // The other prefs stay.
    expect(fake.prefs.scheme).toBe("auto");

    // Off removes the field.
    pick().value = "";
    pick().dispatchEvent(new Event("change", { bubbles: true }));
    await until(() => fake.prefs.designBase === undefined && o!.designBase === undefined);
    expect("designBase" in fake.prefs).toBe(false);
  });

  it("shows the saved design base after a reload", async () => {
    await mount({ designBase: "material" });
    expect(o!.designBase).toBe("material");
    await openMenu();
    await section("Settings");
    expect(($("[data-menu] #os-design-base") as HTMLSelectElement).value).toBe("material");
  });

  it("starts the composer at the saved default takes", async () => {
    await mount({ takes: 3 });
    expect(o!.count).toBe(3);
    expect(o!.takes).toBe(3);
  });

  it("hides the icon; a double tap of Alt still opens Onsite, and the panel shows it again", async () => {
    await mount();
    await openMenu();
    item("Hide icon")!.click();
    await until(() => fake.prefs.hidden === true);
    expect($("[data-dock]")).toBeNull();
    expect($("[data-dockmore]")).toBeNull();
    await until(() => $(".toast")?.textContent?.includes("Double-tap") === true);
    const tap = () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt", cancelable: true }));
    };
    tap();
    tap();
    expect(o!.open).toBe(true);
    expect($("[data-hiddenbar]")).not.toBeNull();
    // The menu still opens from the panel, and offers Show icon.
    $("[data-panel] [data-menu-button]")!.click();
    expect(item("Show icon")).toBeDefined();
    key("Escape");
    o!.setOpen(true);
    $("[data-hiddenbar] button")!.click();
    await until(() => fake.prefs.hidden === undefined);
    expect($("[data-dock]")).not.toBeNull();
    expect($("[data-hiddenbar]")).toBeNull();
  });

  it("starts hidden from the prefs, and says how to bring the icon back only the first time", async () => {
    localStorage.setItem("onsite:hid-once", "1");
    await mount({ hidden: true });
    expect($("[data-dock]")).toBeNull();
    o!.setOpen(true);
    $("[data-hiddenbar] button")!.click();
    await until(() => $("[data-dock]") !== null);
    await openMenu();
    item("Hide icon")!.click();
    await until(() => fake.prefs.hidden === true);
    expect($(".toast")).toBeNull();
  });
});

describe("Working animation and Motion", () => {
  /** A state with one run that works. */
  const working = (): ThreadState => {
    const s = emptyState();
    s.entries = [{ id: "r1", at: "2026-11-28T10:00:00Z", who: "person", kind: "ask", text: "Hi", steps: [] }];
    s.running = ["r1"];
    s.seq = 1;
    return s;
  };
  const logo = () => $("[data-dock] svg[data-logo]");
  const pulses = () => Boolean(logo()?.querySelector(".dotpulse"));
  const reducedStyle = () => o!.shadow.querySelector<HTMLStyleElement>("style[data-reduced]")!;
  const pressed = (label: string) =>
    $$(`[data-menu] [aria-label="${label}"] button`).find((b) => b.getAttribute("aria-pressed") === "true")
      ?.textContent;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("moves the brackets while a run works, by Corner hops at first, and settles when the run ends", async () => {
    await mount(undefined, working());
    await until(() => o!.thread.running.includes("r1"));
    expect(o!.working).toBe("hops");
    expect(o!.logo.moving).toBe(true);
    expect(pulses()).toBe(false);
    // The brackets leave their corners: the code sets their dash offsets.
    await until(() => [...logo()!.querySelectorAll("path")].some((p) => p.style.getPropertyValue("stroke-dashoffset")));
    hot.emit("onsite:state", { ...emptyState(), entries: working().entries, seq: 2 });
    await until(() => !o!.logo.moving, 3000);
    expect([...logo()!.querySelectorAll("path")].map((p) => p.style.getPropertyValue("stroke-dashoffset"))).toEqual([
      "",
      "",
      "",
      "",
    ]);
  });

  it("saves the working animation, and Pulse pulses the dot with no travel", async () => {
    await mount(undefined, working());
    await until(() => o!.thread.running.includes("r1"));
    await openMenu();
    await section("Settings");
    expect(pressed("Working animation")).toBe("Corner hops");
    expect($$('[data-menu] [aria-label="Working animation"] button').map((b) => b.textContent)).toEqual([
      "Corner hops",
      "Relay",
      "Pulse",
    ]);
    $('[data-menu] [data-mkey="set:Working animation:relay"]')!.click();
    await until(() => fake.prefs.working === "relay" && o!.working === "relay");
    expect(pressed("Working animation")).toBe("Relay");
    expect(o!.logo.moving).toBe(true);
    $('[data-menu] [data-mkey="set:Working animation:pulse"]')!.click();
    await until(() => fake.prefs.working === "pulse");
    // The relay finishes its move and stops: then the dot pulses with CSS, and no frame is scheduled.
    await until(() => !o!.logo.moving, 3000);
    await until(() => pulses());
    // The other prefs stay.
    expect(fake.prefs.scheme).toBe("auto");
    expect(sessionStorage.getItem("onsite:working")).toBe("pulse");
  });

  it("saves the Motion setting and applies it everywhere: reducedMotion(), data-motion and the still fallbacks", async () => {
    // The system asks for less motion.
    vi.spyOn(window, "matchMedia").mockImplementation(
      (q: string) =>
        ({ matches: q.includes("reduced-motion"), addEventListener() {}, removeEventListener() {} }) as never,
    );
    await mount(undefined, working());
    await until(() => o!.thread.running.includes("r1"));
    // System follows it: no travel, the dot pulses.
    expect(o!.motion).toBe("system");
    expect(o!.host.dataset.motion).toBe("reduce");
    expect(reducedStyle().media).toBe("all");
    expect(o!.logo.moving).toBe(false);
    expect(pulses()).toBe(true);
    await openMenu();
    await section("Settings");
    expect(pressed("Motion")).toBe("System");
    $('[data-menu] [data-mkey="set:Motion:full"]')!.click();
    await until(() => fake.prefs.motion === "full");
    expect(o!.host.dataset.motion).toBe("full");
    expect(reducedStyle().media).toBe("not all");
    expect(o!.logo.moving).toBe(true);
    expect(pulses()).toBe(false);
    $('[data-menu] [data-mkey="set:Motion:reduce"]')!.click();
    await until(() => fake.prefs.motion === "reduce");
    expect(pressed("Motion")).toBe("Reduced");
    expect(o!.host.dataset.motion).toBe("reduce");
    expect(reducedStyle().media).toBe("all");
    expect(pulses()).toBe(true);
    // The dock's glide to a new anchor jumps too: the snap reads reducedMotion().
    $('[data-menu] [data-mkey="set:dock:top-left"]')!.click();
    expect($("[data-dock]")!.classList.contains("snapping")).toBe(false);
  });

  it("starts with the saved choices", async () => {
    await mount({ working: "relay", motion: "reduce" });
    expect(o!.working).toBe("relay");
    expect(o!.motion).toBe("reduce");
    expect(o!.host.dataset.motion).toBe("reduce");
    await openMenu();
    await section("Settings");
    expect(pressed("Working animation")).toBe("Relay");
    expect(pressed("Motion")).toBe("Reduced");
  });

  it("goes back to the choice it had when the save fails", async () => {
    await mount();
    await openMenu();
    await section("Settings");
    const save = fake.routes["POST prefs"];
    fake.routes["POST prefs"] = () => {
      throw new Error("disk full");
    };
    $('[data-menu] [data-mkey="set:Motion:reduce"]')!.click();
    await until(() => $(".toast")?.textContent?.includes("Could not keep the motion") === true);
    expect(o!.motion).toBe("system");
    expect(o!.host.dataset.motion).toBe("full");
    fake.routes["POST prefs"] = save;
  });
});

describe("Frame animation, Frame outline and Frame labels", () => {
  const choices = (label: string) => $$(`[data-menu] [aria-label="${label}"] button`).map((b) => b.textContent);
  const pressed = (label: string) =>
    $$(`[data-menu] [aria-label="${label}"] button`).find((b) => b.getAttribute("aria-pressed") === "true")
      ?.textContent;

  it("follow Working animation in Settings, start at their defaults, and save each choice", async () => {
    await mount();
    await openMenu();
    await section("Settings");
    const rows = $$("[data-menu] .mset > :first-child").map((l) => l.textContent);
    const at = rows.indexOf("Working animation");
    expect(rows.slice(at, at + 4)).toEqual(["Working animation", "Frame animation", "Frame outline", "Frame labels"]);
    expect(choices("Frame animation")).toEqual(["Same as icon", "Off"]);
    expect(choices("Frame outline")).toEqual(["Corners", "Line", "None"]);
    expect(choices("Frame labels")).toEqual(["On hover", "Always", "Off"]);
    expect([pressed("Frame animation"), pressed("Frame outline"), pressed("Frame labels")]).toEqual([
      "Same as icon",
      "Corners",
      "On hover",
    ]);
    expect(menu().textContent).toContain("How a frame's corners move while the agent works on it.");
    $('[data-menu] [data-mkey="set:Frame animation:off"]')!.click();
    await until(() => fake.prefs.frameMotion === "off" && o!.framePrefs.motion === "off");
    $('[data-menu] [data-mkey="set:Frame outline:line"]')!.click();
    await until(() => fake.prefs.frameOutline === "line" && o!.framePrefs.outline === "line");
    $('[data-menu] [data-mkey="set:Frame labels:always"]')!.click();
    await until(() => fake.prefs.frameLabels === "always" && o!.framePrefs.labels === "always");
    expect([pressed("Frame animation"), pressed("Frame outline"), pressed("Frame labels")]).toEqual([
      "Off",
      "Line",
      "Always",
    ]);
    // The tab keeps them for the first render after a reload, and the other prefs stay.
    await until(() => sessionStorage.getItem("onsite:frame-outline") === "line");
    expect(fake.prefs.scheme).toBe("auto");
    // Back to a default: the tab drops it.
    $('[data-menu] [data-mkey="set:Frame outline:corners"]')!.click();
    await until(() => o!.framePrefs.outline === "corners" && sessionStorage.getItem("onsite:frame-outline") === null);
  });

  it("come back from the prefs after a reload", async () => {
    await mount({ frameMotion: "off", frameOutline: "none", frameLabels: "off" });
    await until(() => o!.framePrefs.labels === "off");
    expect(o!.framePrefs).toEqual({ motion: "off", outline: "none", labels: "off" });
    await openMenu();
    await section("Settings");
    expect([pressed("Frame animation"), pressed("Frame outline"), pressed("Frame labels")]).toEqual([
      "Off",
      "None",
      "Off",
    ]);
  });

  it("go back to the choice they had when the save fails", async () => {
    await mount();
    await openMenu();
    await section("Settings");
    fake.routes["POST prefs"] = () => {
      throw new Error("disk full");
    };
    $('[data-menu] [data-mkey="set:Frame labels:off"]')!.click();
    await until(() => $(".toast")?.textContent?.includes("Could not keep the frame setting") === true);
    expect(o!.framePrefs.labels).toBe("hover");
  });
});

describe("Show the original everywhere", () => {
  const at = "2026-11-28T10:00:00Z";
  /** Two asks, each with an open take that shows; ask 1 has a second take. Ask 2's take shows last. */
  const twoAsks = (): ThreadState => {
    const s = emptyState();
    s.entries = [
      { id: "r1", at, who: "person", kind: "takes", text: "Two ideas for the budget" },
      { id: "r1", at, who: "agent", kind: "takes", text: "Done.", takes: [1, 2] },
      { id: "r2", at, who: "person", kind: "ask", text: "Bigger title" },
      { id: "r2", at, who: "agent", kind: "ask", text: "Done.", takes: [1] },
    ];
    s.takes = [
      { id: "r1-1", no: 1, of: "r1", version: 1, line: "r1-1", state: "open", files: [] },
      { id: "r1-2", no: 2, of: "r1", version: 1, line: "r1-2", state: "open", files: [] },
      { id: "r2-1", no: 1, of: "r2", version: 1, line: "r2-1", state: "open", files: [] },
    ];
    s.showing = ["r1-2", "r2-1"];
    s.shown = "r2-1";
    return s;
  };
  const everywhere = () => $('[data-mkey="item:original"]');

  it("offers nothing while no take shows", async () => {
    await mount();
    await openMenu();
    expect(everywhere()).toBeNull();
  });

  it("shows the original for every ask with one press, and their takes again with the next", async () => {
    await mount(undefined, twoAsks());
    await until(() => o!.thread.showing.length === 2);
    await openMenu();
    expect(everywhere()!.textContent).toContain("Show the original everywhere");
    expect(everywhere()!.querySelector(".mhint")?.textContent).toBe("2 asks");

    everywhere()!.click();
    await until(() => fake.state.showing.length === 0 && !o!.busy);
    // The menu stays open, and the same item now goes back.
    await until(() => everywhere()?.textContent?.includes("Show the takes again") === true);
    expect(menu().hidden).toBe(false);
    expect(everywhere()!.querySelector(".mhint")?.textContent).toBe("2 asks");

    everywhere()!.click();
    await until(() => fake.state.showing.length === 2 && !o!.busy);
    expect(fake.state.showing).toEqual(["r1-2", "r2-1"]);
    // The take that showed last shows last again: the next ask builds on it.
    expect(fake.state.shown).toBe("r2-1");
    await until(() => everywhere()?.textContent?.includes("Show the original everywhere") === true);
  });

  it("forgets what showed when the person shows a take, and leaves a stale take hidden", async () => {
    await mount(undefined, twoAsks());
    await until(() => o!.thread.showing.length === 2);
    await o!.toggleEverywhere();
    expect(o!.everywhere()).toBe("back");
    await o!.show("r1-1");
    expect(o!.everywhere()).toBe("original");
    await o!.show("");
    expect(o!.everywhere()).toBe("");

    // Again, and ask 2's take goes stale while the original shows.
    await o!.show("r1-2");
    await o!.show("r2-1");
    await o!.toggleEverywhere();
    const s = structuredClone(fake.state);
    s.takes[2]!.stale = ["src/pages/Projects.tsx"];
    s.seq += 1;
    fake.state = s;
    hot.emit("onsite:state", structuredClone(s));
    await until(() => o!.thread.takes[2]?.stale !== undefined);
    await o!.toggleEverywhere();
    expect(fake.state.showing).toEqual(["r1-2"]);
    expect(o!.toast?.text).toBe("Take 1 was made on an older version of Projects.tsx, so Onsite shows the original.");
  });
});
