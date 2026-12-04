// @vitest-environment happy-dom
// Hide Onsite, against the fake server: ⌥H, the eye in the panel's header,
// the menu and a click on the faded dock hide every part of Onsite but the
// dock, or show them again. While hidden, Alt picks nothing, a toast is
// dropped, and the app gets every click and key. It lasts for the tab, and
// it is not the setting that hides only the icon.

import type { WsEventName, WsEvents } from "@onsite/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { httpClient } from "../src/client.ts";
import type { StudioLink } from "../src/link.ts";
import { Overlay } from "../src/overlay.ts";
import { css } from "../src/styles.ts";
import { FakeHot, FakeOnsite, fakeFetch, PAGE_STAMPS } from "./fake-server.ts";

const until = async (f: () => boolean, ms = 3000) => {
  for (let t = 0; t < ms && !f(); t += 5) await new Promise((r) => setTimeout(r, 5));
  if (!f()) throw new Error("timed out");
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAGE = `
  <main data-onsite-src="src/pages/Projects.tsx:12:5" data-onsite-comp="Projects">
    <h1 data-onsite-src="${PAGE_STAMPS.title}" data-onsite-comp="Projects">Projects</h1>
    <input id="search" data-onsite-src="src/pages/Projects.tsx:20:7" />
  </main>`;

let o: Overlay | null = null;
let fake: FakeOnsite;

async function mount() {
  const hot = new FakeHot();
  fake = new FakeOnsite(
    <E extends WsEventName>(event: E, data: WsEvents[E]) => queueMicrotask(() => hot.emit(event, data)),
    2,
  );
  o = new Overlay({ client: httpClient({ fetch: fakeFetch(fake) }), hot, updateWait: 20 });
  // The listeners attach once the hot context resolves.
  await sleep(30);
  return o;
}

const $ = (sel: string) => o!.shadow.querySelector<HTMLElement>(sel);
const dock = () => $("[data-dock]")!;
const hiddenAll = () => o!.host.hasAttribute("data-hide-all");
/** ⌥H as a Mac sends it: the H key, and the character that ⌥H types. */
const optionH = (el: EventTarget) => {
  const e = new KeyboardEvent("keydown", {
    key: "˙",
    code: "KeyH",
    altKey: true,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  el.dispatchEvent(e);
  return e;
};

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = PAGE;
});
afterEach(() => {
  o?.destroy();
  o = null;
  fake.close();
});

describe("Hide Onsite", () => {
  it("hides with ⌥H on the page and shows again with ⌥H, by the H key, not the character", async () => {
    await mount();
    o!.setOpen(true);
    expect(hiddenAll()).toBe(false);
    const e = optionH(document.body);
    expect(e.defaultPrevented).toBe(true);
    expect(hiddenAll()).toBe(true);
    expect(o!.hideAll).toBe(true);
    // The dock stays: faded, with an eye-off, and it says how to show Onsite again.
    expect(dock().classList.contains("away")).toBe(true);
    expect(dock().getAttribute("aria-label")).toMatch(/^Show Onsite/);
    expect($("[data-dockmore]")).toBeNull();
    // The panel keeps its state: it is open again once Onsite shows.
    expect(o!.open).toBe(true);
    optionH(document.body);
    expect(hiddenAll()).toBe(false);
    expect(dock().classList.contains("away")).toBe(false);
    expect($("[data-panel]")).not.toBeNull();
  });

  it("types as usual in the app's text field, and hides from Onsite's composer", async () => {
    await mount();
    const input = document.querySelector<HTMLInputElement>("#search")!;
    input.focus();
    const e = optionH(input);
    expect(e.defaultPrevented).toBe(false);
    expect(hiddenAll()).toBe(false);
    input.blur();
    o!.setOpen(true);
    await until(() => o!.textarea.isConnected);
    o!.textarea.focus();
    expect(optionH(o!.textarea).defaultPrevented).toBe(true);
    expect(hiddenAll()).toBe(true);
    // The focus leaves the hidden composer for the dock, so the next key press can show Onsite again.
    expect(o!.shadow.activeElement).toBe(dock());
  });

  it("hides from the eye in the panel's header and from the menu, and the faded dock shows Onsite again", async () => {
    await mount();
    o!.setOpen(true);
    const eye = $("[data-head] [data-hide-all]")!;
    expect(eye.getAttribute("aria-label")).toBe("Hide Onsite");
    expect(eye.dataset.tipKeys).toMatch(/H$/);
    eye.click();
    expect(hiddenAll()).toBe(true);
    // A click on the faded dock shows Onsite, and does not close the panel.
    dock().click();
    expect(hiddenAll()).toBe(false);
    expect(o!.open).toBe(true);
    // The menu has Hide Onsite, with its shortcut, next to the setting that hides only the icon.
    o!.menu.show();
    const items = [...o!.shadow.querySelectorAll<HTMLElement>("[data-menu] .mitem")].map((b) => b.textContent);
    expect(items).toContainEqual(expect.stringMatching(/^Hide Onsite.*H$/));
    expect(items).toContainEqual(expect.stringMatching(/^Hide icon/));
    $('[data-mkey="item:hide-all"]')!.click();
    expect(hiddenAll()).toBe(true);
    expect(o!.menu.open).toBe(false);
    // It is not the setting that hides the icon.
    expect(o!.hidden).toBe(false);
  });

  it("lists ⌥H in the dock's tooltip of shortcuts", async () => {
    await mount();
    const rows = [...o!.shadow.querySelectorAll("[data-tip] dt")].map((d) => d.textContent);
    expect(rows).toContain("Hide Onsite");
    const keys = [...o!.shadow.querySelectorAll("[data-tip] dd")].at(rows.indexOf("Hide Onsite"))!;
    expect([...keys.querySelectorAll("kbd")].at(-1)?.textContent).toBe("H");
  });

  it("hides every part but the dock, picks nothing with Alt, and drops a toast", async () => {
    await mount();
    // The CSS on the host hides the page layer, the quick chat, the panel, the menu, the toast and the tooltips.
    expect(css).toContain(
      ":host([data-hide-all]) > :not(style):not(.ui), :host([data-hide-all]) .ui > :not(.mover),\n:host([data-hide-all]) .mover > :not(.dock) { display: none !important; }",
    );
    expect(css).toMatch(/\.dock\.away \{ scale: \.75; opacity: \.4;/);
    optionH(document.body);
    // Alt held: no Changes view.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
    await sleep(450);
    expect(o!.alt).toBe("off");
    // An Alt-click on the page is the app's: no selection, no quick chat.
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true });
    document.querySelector("h1")!.dispatchEvent(click);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt" }));
    expect(click.defaultPrevented).toBe(false);
    expect(o!.pins).toHaveLength(0);
    expect(o!.quick).toBe(false);
    // A toast that comes while hidden is dropped.
    o!.showToast("Kept take 1");
    expect(o!.toast).toBeNull();
  });

  it("side by side, hides the page's parts and keeps the docked panel, whose eye shows Onsite again", async () => {
    const hot = new FakeHot();
    fake = new FakeOnsite(
      <E extends WsEventName>(event: E, data: WsEvents[E]) => queueMicrotask(() => hot.emit(event, data)),
      2,
    );
    const column = document.body.appendChild(document.createElement("div"));
    const studio: StudioLink = { win: window, column, owns: () => true, docked: () => {}, leave: () => {} };
    o = new Overlay({ client: httpClient({ fetch: fakeFetch(fake) }), hot, updateWait: 20, studio });
    await sleep(30);
    const eye = () => o!.uiRoot.querySelector<HTMLElement>("[data-deck-head] [data-hide-all]");
    await until(() => eye() !== null);
    expect(eye()!.getAttribute("aria-pressed")).toBe("false");
    // The eye, not ⌥H: here the studio's window is the page's too, so the overlay would hear the key twice.
    eye()!.click();
    expect(hiddenAll()).toBe(true);
    // The docked panel stays in its column, and its eye is pressed.
    expect(o!.uiRoot.querySelector("[data-panel]")).not.toBeNull();
    expect(eye()!.getAttribute("aria-pressed")).toBe("true");
    eye()!.click();
    expect(hiddenAll()).toBe(false);
  });

  it("lasts for the tab: a new overlay in the same tab starts hidden", async () => {
    await mount();
    optionH(document.body);
    expect(sessionStorage.getItem("onsite:hide-all")).toBe("1");
    o!.destroy();
    fake.close();
    await mount();
    expect(o!.hideAll).toBe(true);
    expect(hiddenAll()).toBe(true);
    optionH(document.body);
    expect(sessionStorage.getItem("onsite:hide-all")).toBeNull();
  });
});
