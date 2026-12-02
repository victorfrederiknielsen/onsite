// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { type Edges, fit, held, inUse, lower, makeSpace, type SeatRead, seat, within } from "./space.ts";

type Style = Partial<{ position: string; overflowX: string; overflowY: string; top: string; bottom: string }>;

/** A page to read with no layout: each element's style and box come from these maps. */
function reader(styles: Map<Element, Style>, boxes: Map<Element, Edges>, height = 800): SeatRead {
  return {
    style: (el) => ({
      position: "static",
      overflowX: "visible",
      overflowY: "visible",
      top: "auto",
      bottom: "auto",
      ...styles.get(el),
    }),
    rect: (el) => boxes.get(el) ?? { left: 0, top: 0, right: 0, bottom: 0 },
    inner: (el) => boxes.get(el) ?? { left: 0, top: 0, right: 0, bottom: 0 },
    height: () => height,
  };
}

const box = (left: number, top: number, right: number, bottom: number): Edges => ({ left, top, right, bottom });

describe("seat", () => {
  let styles: Map<Element, Style>;
  let boxes: Map<Element, Edges>;
  /** Makes nested divs in the body: the first is the outermost. Returns them in that order. */
  const nest = (n: number) => {
    const out: HTMLElement[] = [];
    let at: HTMLElement = document.body;
    for (let i = 0; i < n; i++) {
      const d = document.createElement("div");
      at.append(d);
      out.push(d);
      at = d;
    }
    return out;
  };

  beforeEach(() => {
    document.body.innerHTML = "";
    styles = new Map();
    boxes = new Map();
  });

  it("leaves an element in plain flow to the viewport, scrolling with the page", () => {
    const [, , el] = nest(3);
    expect(seat(el!, reader(styles, boxes))).toEqual({ clip: null, fixed: false });
  });

  it("cuts an element to the inside of each scroll area around it", () => {
    const [outer, inner, el] = nest(3);
    styles.set(outer!, { overflowX: "hidden", overflowY: "auto" });
    boxes.set(outer!, box(0, 100, 500, 400));
    styles.set(inner!, { overflowX: "auto", overflowY: "visible" });
    boxes.set(inner!, box(50, 0, 300, 900));
    // The inner area cuts on x only, as its overflow-y is visible.
    expect(seat(el!, reader(styles, boxes)).clip).toEqual(box(50, 100, 300, 400));
  });

  it("lets an absolutely positioned box escape the areas up to its containing block", () => {
    const [positioned, between, el] = nest(3);
    styles.set(positioned!, { position: "relative", overflowX: "hidden", overflowY: "hidden" });
    boxes.set(positioned!, box(0, 0, 600, 600));
    styles.set(between!, { overflowX: "auto", overflowY: "auto" });
    boxes.set(between!, box(100, 100, 200, 200));
    styles.set(el!, { position: "absolute" });
    // The area between it and its containing block does not cut it; the containing block does.
    expect(seat(el!, reader(styles, boxes)).clip).toEqual(box(0, 0, 600, 600));
  });

  it("holds an element in a fixed container in place, and stops at the container", () => {
    const [area, fixed, el] = nest(3);
    styles.set(area!, { overflowX: "hidden", overflowY: "hidden" });
    boxes.set(area!, box(0, 0, 10, 10));
    styles.set(fixed!, { position: "fixed" });
    expect(seat(el!, reader(styles, boxes))).toEqual({ clip: null, fixed: true });
  });

  it("holds an element in a stuck sticky container in place, and not one that is not stuck", () => {
    const [sticky, el] = nest(2);
    styles.set(sticky!, { position: "sticky", top: "0px", overflowX: "hidden", overflowY: "auto" });
    boxes.set(sticky!, box(0, 0, 200, 800));
    // A sticky sidebar that is also a scroll area: it cuts its links and stays put.
    expect(seat(el!, reader(styles, boxes))).toEqual({ clip: box(0, 0, 200, 800), fixed: true, sticky });
    boxes.set(sticky!, box(0, 300, 200, 1100));
    expect(seat(el!, reader(styles, boxes)).fixed).toBe(false);
    // Stuck or not, its drawings go in the container's lane (T-040).
    expect(seat(el!, reader(styles, boxes)).sticky).toBe(sticky);
  });

  it("does not hold a sticky element that sticks in a scroll area of its own", () => {
    const [area, sticky, el] = nest(3);
    styles.set(area!, { overflowX: "auto", overflowY: "auto" });
    boxes.set(area!, box(0, 0, 400, 400));
    styles.set(sticky!, { position: "sticky", top: "0px" });
    boxes.set(sticky!, box(0, 0, 400, 40));
    expect(seat(el!, reader(styles, boxes)).fixed).toBe(false);
  });

  it("gives the body's overflow to the viewport while the root's overflow is visible", () => {
    const [el] = nest(1);
    styles.set(document.body, { overflowX: "hidden", overflowY: "hidden" });
    boxes.set(document.body, box(0, 0, 100, 100));
    expect(seat(el!, reader(styles, boxes)).clip).toBeNull();
    styles.set(document.documentElement, { overflowX: "hidden", overflowY: "hidden" });
    expect(seat(el!, reader(styles, boxes)).clip).toEqual(box(0, 0, 100, 100));
  });
});

describe("within", () => {
  it("gives the part of a box inside an area, or null", () => {
    const area = box(10, 10, 100, 100);
    expect(within({ left: 0, top: 50, width: 40, height: 100 }, area)).toEqual({
      left: 10,
      top: 50,
      width: 30,
      height: 50,
    });
    expect(within({ left: 0, top: 0, width: 5, height: 5 }, area)).toBeNull();
    expect(within({ left: 20, top: 20, width: 10, height: 10 }, box(-Infinity, 0, Infinity, 50))).toEqual({
      left: 20,
      top: 20,
      width: 10,
      height: 10,
    });
  });
});

describe("held (T-040)", () => {
  /** A part beside an element: 8 px under its top, kept 8 px inside the viewport's top edge. */
  const beside = (elTop: number) => Math.max(8, elTop + 8);

  it("is true for a part that the viewport's edge holds", () => {
    // The element's top is far above the viewport: the part stays at the edge.
    expect(held(beside(-500), (dy) => beside(-500 + dy))).toBe(true);
  });

  it("is false for a part that moves with its element", () => {
    expect(held(beside(200), (dy) => beside(200 + dy))).toBe(false);
  });

  it("is true where the edge starts to hold the part: one way is enough", () => {
    // At the top of the page only a scroll down can come, and then the edge holds the part.
    expect(held(beside(0), (dy) => beside(dy))).toBe(true);
  });

  it("is false for a part that changes sides on a one-pixel scroll", () => {
    expect(held(100, (dy) => (dy < 0 ? 40 : 160))).toBe(false);
  });

  it("moves a plain box lower, and gives back the same box for 0", () => {
    const b = { left: 1, top: 2, width: 3, height: 4 };
    expect(lower(b, 5)).toEqual({ left: 1, top: 7, width: 3, height: 4 });
    expect(lower(b, 0)).toBe(b);
  });
});

describe("fit (T-040)", () => {
  const frame = { w: 1280, h: 3000, x: 0, y: 900, vw: 1280, vh: 860 };

  it("gives the clip box no size while nothing in its space shows", () => {
    const s = makeSpace(document.createElement("div"));
    fit(s, frame);
    expect([s.clip.style.width, s.clip.style.height]).toEqual(["0px", "0px"]);
    const part = document.createElement("div");
    part.hidden = true;
    const quick = document.createElement("div");
    quick.style.visibility = "hidden";
    s.origin.append(part, quick);
    expect(inUse(s)).toBe(false);
    fit(s, frame);
    expect(s.clip.style.height).toBe("0px");
  });

  it("gives the clip box the document's size while a part shows", () => {
    const s = makeSpace(document.createElement("div"));
    s.origin.append(document.createElement("div"));
    expect(inUse(s)).toBe(true);
    fit(s, frame);
    expect([s.clip.style.width, s.clip.style.height]).toEqual(["1280px", "3000px"]);
    expect(s.origin.style.top).toBe("900px");
  });
});
