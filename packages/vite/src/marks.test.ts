// The mapping from changed lines to stamped elements and style selectors,
// and the line diff of the Alt view. Ported from Loupe (T-196).

import { describe, expect, it } from "vitest";
import {
  changedFrom,
  changedIn,
  cssSelectors,
  diff,
  MAX_SELECTORS_PER_RULE,
  mapRange,
  marksOf,
  touched,
} from "./marks.ts";
import { stamp } from "./stamp.ts";

const file = "src/Card.tsx";
const card = [
  "export function Card({ items }: { items: string[] }) {", // 1
  "  const total = items.length;", // 2
  "  return (", // 3
  '    <div className="card">', // 4
  "      <h2>Title</h2>", // 5
  "      <p>", // 6
  "        {total} items", // 7
  "      </p>", // 8
  "      <ul>", // 9
  "        {items.map((i) => (", // 10
  "          <li key={i}>{i}</li>", // 11
  "        ))}", // 12
  "      </ul>", // 13
  "    </div>", // 14
  "  );", // 15
  "}", // 16
].join("\n");

const s = (line: number, col: number) => `${file}:${line}:${col}`;

describe("touched", () => {
  it("names the same stamps that stamp() writes", async () => {
    const out = (await stamp(card, file))!;
    for (const st of touched(card, file, [{ from: 1, to: 16 }])) expect(out.code).toContain(`data-onsite-src="${st}"`);
  });

  it("takes the innermost element that holds a change inside it", () => {
    expect(touched(card, file, [{ from: 7, to: 7 }])).toEqual([s(6, 7)]);
    // The opening line of the card: the card, not its children.
    expect(touched(card, file, [{ from: 4, to: 4 }])).toEqual([s(4, 5)]);
  });

  it("takes the outermost of the elements that a change holds whole", () => {
    expect(touched(card, file, [{ from: 5, to: 8 }])).toEqual([s(5, 7), s(6, 7)]);
    expect(touched(card, file, [{ from: 9, to: 13 }])).toEqual([s(9, 7)]);
    expect(touched(card, file, [{ from: 11, to: 11 }])).toEqual([s(11, 11)]);
  });

  it("takes the element around the point of a removal", () => {
    // Lines removed before line 9: between the paragraph and the list.
    expect(touched(card, file, [{ from: 9, to: 8 }])).toEqual([s(4, 5)]);
  });

  it("takes the outermost elements of the function for a change of logic", () => {
    expect(touched(card, file, [{ from: 2, to: 2 }])).toEqual([s(4, 5)]);
    // An import line is in no function: nothing.
    expect(touched(`import x from 'y';\n${card}`, file, [{ from: 1, to: 1 }])).toEqual([]);
  });

  it("takes nothing in a file that does not parse", () => {
    expect(touched("export const A = () => <div>", file, [{ from: 1, to: 1 }])).toEqual([]);
  });
});

const css = [
  ":root { --ink: #111; }", // 1
  ".card {", // 2
  "  color: red;", // 3
  "}", // 4
  ".card h2, .btn:hover { font-weight: 600; }", // 5
  "/* a { } */", // 6
  "@media (min-width: 600px) {", // 7
  "  .grid > li::before {", // 8
  "    content: '{';", // 9
  "  }", // 10
  "}", // 11
  "@keyframes spin { from { opacity: 0 } to { opacity: 1 } }", // 12
].join("\n");

describe("cssSelectors", () => {
  it("takes the selectors of the rules that a change meets, at rest", () => {
    expect(cssSelectors(css, [{ from: 3, to: 3 }])).toEqual([".card"]);
    expect(cssSelectors(css, [{ from: 5, to: 5 }])).toEqual([".card h2", ".btn"]);
    expect(cssSelectors(css, [{ from: 9, to: 9 }])).toEqual([".grid > li"]);
    expect(cssSelectors(css, [{ from: 1, to: 1 }])).toEqual([]);
    expect(cssSelectors(css, [{ from: 6, to: 6 }])).toEqual([]);
    expect(cssSelectors(css, [{ from: 12, to: 12 }])).toEqual([]);
  });

  it("gives at most MAX_SELECTORS_PER_RULE selectors for one rule", () => {
    const many = `${Array.from({ length: 50 }, (_, i) => `.c${i}`).join(", ")} { color: red; }`;
    expect(cssSelectors(many, [{ from: 1, to: 1 }])).toHaveLength(MAX_SELECTORS_PER_RULE);
  });
});

describe("marksOf", () => {
  it("gives stamps for JSX, selectors for CSS and nothing for other files", () => {
    expect(marksOf(file, card, [{ from: 7, to: 7 }])).toEqual({ stamps: [s(6, 7)], selectors: [] });
    expect(marksOf("src/a.css", css, [{ from: 3, to: 3 }])).toEqual({ stamps: [], selectors: [".card"] });
    expect(marksOf("src/a.ts", "export const a = 1;", [{ from: 1, to: 1 }])).toEqual({ stamps: [], selectors: [] });
  });
});

describe("diff and mapRange", () => {
  it("finds each changed run of lines", () => {
    const a = "a\nb\nc\nd\ne";
    expect(diff(a, a)).toEqual([]);
    expect(diff(a, "a\nB\nc\nd\nE")).toEqual([
      { aFrom: 2, aTo: 2, bFrom: 2, bTo: 2 },
      { aFrom: 5, aTo: 5, bFrom: 5, bTo: 5 },
    ]);
    // An insertion: an empty side is the point before its from.
    expect(diff(a, "a\nb\nx\ny\nc\nd\ne")).toEqual([{ aFrom: 3, aTo: 2, bFrom: 3, bTo: 4 }]);
    expect(changedIn(a, "a\nc\nd\ne")).toEqual([{ from: 2, to: 1 }]);
    expect(changedFrom(a, "a\nc\nd\ne")).toEqual([{ from: 2, to: 2 }]);
  });

  it("moves a take's lines into the lines of the shown version", () => {
    // The shown version added two lines after line 1 of the disk's file.
    const hunks = diff("a\nb\nc\nd", "a\nx\ny\nb\nc\nd");
    expect(mapRange(hunks, { from: 3, to: 4 })).toEqual({ from: 5, to: 6 });
    expect(mapRange(hunks, { from: 1, to: 1 })).toEqual({ from: 1, to: 1 });
    expect(mapRange(hunks, { from: 3, to: 2 })).toEqual({ from: 5, to: 4 });
    // A line that the shown version replaced maps to its replacement.
    const repl = diff("a\nb\nc", "a\nB1\nB2\nc");
    expect(mapRange(repl, { from: 2, to: 2 })).toEqual({ from: 2, to: 3 });
  });
});
