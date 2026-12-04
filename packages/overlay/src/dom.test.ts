// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { h, morph, morphChildren, patch, same, twins } from "./dom.ts";

describe("update in place (morph, T-031)", () => {
  it("keeps the element and its text node, and changes only the text", () => {
    const live = h("p", { class: "reply" }, "Reading");
    const text = live.firstChild!;
    morph(live, h("p", { class: "reply" }, "Reading Card.tsx"));
    expect(live.firstChild).toBe(text);
    expect(live.textContent).toBe("Reading Card.tsx");
  });

  it("adds only the new piece to a text that grows, so a selection in it holds (T-043)", () => {
    const live = h("p", { class: "reply" }, "I look at the heading");
    document.body.append(live);
    const text = live.firstChild as Text;
    const word = document.createRange();
    word.setStart(text, 14);
    word.setEnd(text, 21);
    expect(word.toString()).toBe("heading");
    // Setting the whole text would collapse the selection in a browser. happy-dom keeps it either way, so check the call.
    const add = vi.spyOn(text, "appendData");
    morph(live, h("p", { class: "reply" }, "I look at the heading and the button."));
    expect(add).toHaveBeenCalledWith(" and the button.");
    expect(live.firstChild).toBe(text);
    expect(word.toString()).toBe("heading");
    // Text that loses its end changes only after the start it keeps (T-049).
    const cut = vi.spyOn(text, "replaceData");
    morph(live, h("p", { class: "reply" }, "I look at the heading and the"));
    expect(cut).toHaveBeenCalledWith(29, 8, "");
    expect(live.firstChild).toBe(text);
    expect(word.toString()).toBe("heading");
    // Text that changes in another way changes after its first different letter.
    morph(live, h("p", { class: "reply" }, "Done."));
    expect(live.textContent).toBe("Done.");
    live.remove();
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

describe("a render never turns one button into another (T-038)", () => {
  const ib = (key: string | null, label: string) => h("button", { class: "ib", "data-key": key, "aria-label": label });

  it("makes Stop a new node in the tools row, so the focus on Send does not go to Stop", () => {
    const tools = h("div", { class: "tools" }, ib("takes", "Takes"), ib("pin", "Pin"), ib("send", "Send"));
    document.body.append(tools);
    const [takes, pin, send] = [...tools.children] as HTMLElement[];
    send!.focus();
    morphChildren(tools, [ib("takes", "Takes"), ib("pin", "Pin"), ib("stop-r1", "Stop"), ib("queue", "Queue")]);
    const [, , stop, queue] = [...tools.children];
    expect(tools.children[0]).toBe(takes);
    expect(tools.children[1]).toBe(pin);
    expect(send!.isConnected).toBe(false);
    expect(stop).not.toBe(send);
    expect(queue).not.toBe(send);
    expect(document.activeElement).not.toBe(stop);
    tools.remove();
  });

  it("turns Send into Stop when the buttons have no key: the bug that keys prevent", () => {
    const tools = h("div", { class: "tools" }, ib(null, "Takes"), ib(null, "Pin"), ib(null, "Send"));
    const send = tools.children[2];
    morphChildren(tools, [ib(null, "Takes"), ib(null, "Pin"), ib(null, "Stop"), ib(null, "Queue")]);
    expect(tools.children[2]).toBe(send);
    expect(send?.getAttribute("aria-label")).toBe("Stop");
  });

  it("finds sibling controls that share a tag and a first class and have no key", () => {
    const tools = h("div", { class: "tools" }, ib("takes", "Takes"), ib(null, "Pin"), ib(null, "Send"));
    expect(twins(h("div", null, tools))).toEqual(["div.tools > button.ib"]);
    // Keys, another first class, and siblings that hold no control do not count.
    const fine = h(
      "div",
      null,
      h("div", { class: "tools" }, ib("pin", "Pin"), ib("send", "Send"), h("button", { class: "grip" })),
      h("ul", null, h("li", { class: "step" }, "Read"), h("li", { class: "step" }, "Wrote")),
      h("span", { class: "chip", "data-key": "c-1" }, h("button", { class: "x" })),
      h("span", { class: "chip", "data-key": "c-2" }, h("button", { class: "x" })),
    );
    expect(twins(fine)).toEqual([]);
    // A sibling that holds a control counts too.
    const chips = h("div", null, h("span", { class: "chip" }, h("button")), h("span", { class: "chip" }, h("button")));
    expect(twins(chips)).toEqual(["div > span.chip"]);
  });
});
