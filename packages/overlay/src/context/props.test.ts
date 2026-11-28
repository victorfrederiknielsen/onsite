// @vitest-environment happy-dom
import { PROPS_CAP } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { byteLength } from "./cut.ts";
import { type FiberLike, plain, propsJson, propsOf } from "./props.ts";

const REACT_ELEMENT = Symbol.for("react.transitional.element");

function ProjectCard() {}
function Projects() {}
function Inner() {}
const Memo = { $$typeof: Symbol.for("react.memo"), type: Inner };

/** A DOM node with a fake fiber chain: host → Inner (memo) → ProjectCard → div → Projects. */
function withFiber(chain: FiberLike[]): Element {
  const el = document.createElement("div");
  for (let i = 0; i < chain.length - 1; i++) chain[i]!.return = chain[i + 1];
  Object.defineProperty(el, "__reactFiber$abc123", { value: chain[0], enumerable: true });
  return el;
}

describe("plain", () => {
  it("leaves out functions, symbols, React elements and DOM nodes", () => {
    const out = plain({
      title: "Northwind",
      budget: 42000,
      onClick: () => {},
      icon: { $$typeof: REACT_ELEMENT, type: "svg", props: {} },
      node: document.createElement("span"),
      sym: Symbol("x"),
      nothing: undefined,
      list: [1, () => {}, "two"],
      when: new Date("2026-11-28T10:00:00Z"),
    });
    expect(out).toEqual({ title: "Northwind", budget: 42000, list: [1, "two"], when: "2026-11-28T10:00:00.000Z" });
  });

  it("leaves out cycles and keeps a value seen twice", () => {
    const shared = { n: 1 };
    const a: Record<string, unknown> = { name: "a", left: shared, right: shared };
    a.self = a;
    expect(plain(a)).toEqual({ name: "a", left: { n: 1 }, right: { n: 1 } });
  });
});

describe("propsJson", () => {
  it("cuts the JSON at PROPS_CAP bytes", () => {
    const { json, cut } = propsJson({
      rows: Array.from({ length: 80 }, (_, i) => ({ id: i, name: `Track number ${i}` })),
    });
    expect(cut).toBe(true);
    expect(byteLength(json)).toBeLessThanOrEqual(PROPS_CAP);
  });

  it("does not cut small props", () => {
    expect(propsJson({ a: 1 })).toEqual({ json: '{"a":1}', cut: false });
  });
});

describe("propsOf", () => {
  it("reads the nearest components from the fiber, innermost first", () => {
    const props = { title: "Northwind", onOpen: () => {} };
    const el = withFiber([
      { tag: 5, type: "div", memoizedProps: { className: "card" } },
      { tag: 0, type: Inner, memoizedProps: { pct: 68 } },
      { tag: 14, type: Memo, memoizedProps: { pct: 68 } },
      { tag: 0, type: ProjectCard, memoizedProps: props },
      { tag: 5, type: "section", memoizedProps: {} },
      { tag: 0, type: Projects, memoizedProps: { filter: "all" } },
    ]);
    const out = propsOf(el);
    expect(out.map((p) => p.comp)).toEqual(["Inner", "ProjectCard", "Projects"]);
    expect(out[1]).toEqual({ comp: "ProjectCard", json: '{"title":"Northwind"}', cut: false });
  });

  it("finds the fiber on an ancestor and returns nothing without React", () => {
    const parent = withFiber([{ tag: 0, type: ProjectCard, memoizedProps: { a: 1 } }]);
    const child = document.createElement("span");
    parent.append(child);
    expect(propsOf(child).map((p) => p.comp)).toEqual(["ProjectCard"]);
    expect(propsOf(document.createElement("p"))).toEqual([]);
  });

  it("names the source when React gives it", () => {
    const el = withFiber([
      { tag: 0, type: ProjectCard, memoizedProps: {}, _debugSource: { fileName: "src/Card.tsx", lineNumber: 9 } },
    ]);
    expect(propsOf(el)[0]?.src).toBe("src/Card.tsx:9:1");
  });
});
