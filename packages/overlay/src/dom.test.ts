// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { h, morph, morphChildren, patch, same } from "./dom.ts";

describe("update in place (morph, T-031)", () => {
  it("keeps the element and its text node, and changes only the text", () => {
    const live = h("p", { class: "reply" }, "Reading");
    const text = live.firstChild!;
    morph(live, h("p", { class: "reply" }, "Reading Card.tsx"));
    expect(live.firstChild).toBe(text);
    expect(live.textContent).toBe("Reading Card.tsx");
  });

  it("follows the newer attributes, and keeps the ones that code set after the render", () => {
    const live = h("button", { class: "ib", "aria-pressed": "true", title: "Old" });
    live.style.left = "12px";
    live.dataset.side = "above";
    live.hidden = true;
    morph(live, h("button", { class: "ib go", title: "New" }));
    expect(live.className).toBe("ib go");
    expect(live.title).toBe("New");
    expect(live.hasAttribute("aria-pressed")).toBe(false);
    expect(live.style.left).toBe("12px");
    expect(live.dataset.side).toBe("above");
    expect(live.hidden).toBe(true);
  });

  it("keeps an entrance class that the element has, and never adds one to an element that stays", () => {
    const line = h("div", { class: "turn in" });
    morph(line, h("div", { class: "turn" }));
    expect(line.className).toBe("turn in");
    const old = h("div", { class: "turn" });
    morph(old, h("div", { class: "turn in" }));
    expect(old.className).toBe("turn");
  });

  it("gives the element that stays the handlers of its newer version", () => {
    const first = vi.fn();
    const second = vi.fn();
    const live = h("button", { on: { click: first } });
    morph(live, h("button", { on: { click: second } }));
    live.click();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    morph(live, h("button"));
    live.click();
    expect(second).toHaveBeenCalledOnce();
  });

  it("keeps the children of a slot: code puts them there", () => {
    const ta = document.createElement("textarea");
    const slot = h("label", { class: "field", "data-slot": "" }, ta);
    morph(slot, h("label", { class: "field", "data-slot": "" }));
    expect(ta.parentNode).toBe(slot);
  });

  it("adds new children at the end and keeps the ones before", () => {
    const list = h("ul", null, h("li", null, "1"), h("li", null, "2"));
    const [a, b] = [...list.children];
    morphChildren(list, [h("li", null, "1"), h("li", null, "2"), h("li", { class: "in" }, "3")]);
    expect(list.children[0]).toBe(a);
    expect(list.children[1]).toBe(b);
    expect(list.children[2]?.className).toBe("in");
    expect(list.textContent).toBe("123");
  });

  it("finds keyed children again when one goes from the middle, and never moves the ones that stay", () => {
    const thread = h(
      "div",
      null,
      h("div", { class: "turn", "data-key": "t:a" }, "A"),
      h("div", { class: "turn", "data-key": "t:b" }, "B"),
      h("div", { class: "turn", "data-key": "t:c" }, "C"),
    );
    const [a, , c] = [...thread.children];
    const moves = vi.spyOn(thread, "insertBefore");
    morphChildren(thread, [
      h("div", { class: "turn", "data-key": "t:a" }, "A"),
      h("div", { class: "turn", "data-key": "t:c" }, "C"),
    ]);
    expect([...thread.children]).toEqual([a, c]);
    expect(moves).not.toHaveBeenCalled();
  });

  it("passes over a part that went to keep the part after it, as when Changes closes over the thread", () => {
    const panel = h(
      "aside",
      null,
      h("div", { class: "head" }),
      h("div", { class: "vhead" }),
      h("div", { class: "body" }),
    );
    const body = panel.children[2];
    morphChildren(panel, [h("div", { class: "head" }), h("div", { class: "body" })]);
    expect(panel.children).toHaveLength(2);
    expect(panel.children[1]).toBe(body);
  });

  it("puts a new element in the place of one with another tag, key or first class", () => {
    expect(same(h("div", { class: "reply" }), h("p", { class: "reply" }))).toBe(false);
    expect(same(h("div", { "data-key": "1" }), h("div", { "data-key": "2" }))).toBe(false);
    expect(same(h("div", { class: "status queued" }), h("div", { class: "status" }))).toBe(true);
    const parent = h("div", null, h("div", { class: "toast", "data-key": "1" }, "Kept"));
    const next = h("div", { class: "toast", "data-key": "2" }, "Skipped");
    expect(patch(parent.firstElementChild, next)).toBe(next);
    expect(parent.firstElementChild).toBe(next);
  });

  it("keeps a checkbox's checked state in step with the render", () => {
    const live = h("input", { type: "checkbox", checked: true });
    live.checked = false;
    morph(live, h("input", { type: "checkbox", checked: true }));
    expect(live.checked).toBe(true);
  });
});
