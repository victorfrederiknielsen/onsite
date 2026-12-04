// @vitest-environment happy-dom
import type { LookShot, StepView } from "@onsite/core";
import { afterEach, describe, expect, it } from "vitest";
import { Lightbox, shotUrl } from "./lightbox.ts";
import { lookElements, notDrawnKind } from "./look.ts";
import { lookText, shotName, stepText } from "./words.ts";

afterEach(() => {
  document.body.replaceChildren();
});

const el = (html: string): Element => {
  const box = document.createElement("div");
  box.innerHTML = html;
  document.body.append(box);
  return box.firstElementChild!;
};

describe("what a look cannot draw", () => {
  it("names an image or a frame from another origin, and never one of the page's own", () => {
    expect(notDrawnKind(el('<img src="https://cdn.other.test/a.png">'))).toBe("image");
    expect(notDrawnKind(el('<img src="https://cdn.other.test/a.png" crossorigin="anonymous">'))).toBeNull();
    expect(notDrawnKind(el('<img src="/logo.png">'))).toBeNull();
    expect(notDrawnKind(el('<img src="data:image/png;base64,AAAA">'))).toBeNull();
    expect(notDrawnKind(el('<video src="https://media.other.test/v.mp4"></video>'))).toBe("video");
    expect(notDrawnKind(el("<video></video>"))).toBeNull();
    expect(notDrawnKind(el('<embed src="/a.pdf">'))).toBe("frame");
    expect(notDrawnKind(el("<div></div>"))).toBeNull();
  });
});

describe("the elements of a look", () => {
  it("takes the first element of each stamp outside Onsite's host, up to three, with its place in the ask", () => {
    const host = document.createElement("onsite-overlay");
    host.innerHTML = '<p data-onsite-src="src/A.tsx:1:1">in the host</p>';
    document.body.append(host);
    el(
      '<div><p data-onsite-src="src/A.tsx:1:1">a</p><p data-onsite-src="src/A.tsx:1:1">a2</p><p data-onsite-src="src/C.tsx:3:3">c</p><p data-onsite-src="src/D.tsx:4:4">d</p><p data-onsite-src="src/E.tsx:5:5">e</p></div>',
    );
    const found = lookElements(
      ["src/A.tsx:1:1", "src/B.tsx:2:2", "src/A.tsx:1:1", "src/C.tsx:3:3", "src/D.tsx:4:4", "src/E.tsx:5:5"],
      host,
    );
    expect(found.map((x) => [x.stamp, x.no, x.el.textContent])).toEqual([
      ["src/A.tsx:1:1", 1, "a"],
      ["src/C.tsx:3:3", 4, "c"],
      ["src/D.tsx:4:4", 5, "d"],
    ]);
  });
});

describe("a look in the thread", () => {
  const shots: LookShot[] = [
    { file: "l0a1b2c3d-page.jpg", kind: "page", w: 1200, h: 800, bytes: 1000 },
    { file: "l0a1b2c3d-el2.jpg", kind: "element", stamp: "src/A.tsx:1:1", w: 300, h: 80, bytes: 100 },
  ];

  it("reads as a plain step, and says why a look has no picture", () => {
    const s: StepView = { tool: "page_look", path: "", look: "l0a1b2c3d", shots };
    expect(stepText(s, true)).toBe("Looked at the page");
    expect(lookText({ ...s, shots: [], missed: "No tab answered within 15 seconds." })).toBe(
      "Looked at the page: no picture, no tab answered within 15 seconds.",
    );
    expect(shotName("page", shots[0]!.file)).toBe("The window");
    expect(shotName("element", shots[1]!.file)).toBe("Element 2");
    expect(shotUrl(shots[0]!)).toBe("/__onsite/looks/l0a1b2c3d-page.jpg");
  });

  it("opens a picture in the full view, moves with the arrows, and gives the focus back on Escape", () => {
    const lb = new Lightbox();
    document.body.append(lb.el);
    const from = document.createElement("button");
    document.body.append(from);
    lb.open(shots, 0, from);
    expect(lb.isOpen).toBe(true);
    const img = () => lb.el.querySelector("[data-lightbox-img]") as HTMLImageElement;
    expect(img().getAttribute("src")).toBe("/__onsite/looks/l0a1b2c3d-page.jpg");
    expect(lb.el.querySelector("figcaption")!.textContent).toContain("The window · 1 of 2");
    expect(lb.key(new KeyboardEvent("keydown", { key: "ArrowRight" }))).toBe(true);
    expect(img().getAttribute("src")).toBe("/__onsite/looks/l0a1b2c3d-el2.jpg");
    expect(lb.el.querySelector("figcaption")!.textContent).toContain("Element 2 · 2 of 2");
    // Other keys go on to the overlay.
    expect(lb.key(new KeyboardEvent("keydown", { key: "a" }))).toBe(false);
    expect(lb.key(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(true);
    expect(lb.isOpen).toBe(false);
    expect(lb.el.childElementCount).toBe(0);
    expect(document.activeElement).toBe(from);
    // Closed, it takes no key.
    expect(lb.key(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
  });

  it("closes on a click on the dim part around the picture, not on the picture", () => {
    const lb = new Lightbox();
    document.body.append(lb.el);
    lb.open(shots, 1);
    (lb.el.querySelector("[data-lightbox-img]") as HTMLElement).click();
    expect(lb.isOpen).toBe(true);
    (lb.el.querySelector("[data-lightbox]") as HTMLElement).click();
    expect(lb.isOpen).toBe(false);
  });
});
