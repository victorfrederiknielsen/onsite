// A frame's corner brackets: the dash of each bracket on a wide, a tall and
// a small box, at rest on the real corners and part way along a side.
import { describe, expect, it } from "vitest";
import { CORNER_ARM, type Corners, cornerDashes, onCorners } from "./corners.ts";
import { FRAME_LINE } from "./frames.ts";

/** The path's length round a box: the line runs FRAME_LINE / 2 inside each edge. */
const around = (w: number, h: number) => 2 * (w - FRAME_LINE + (h - FRAME_LINE));

/** The length of bracket i's dash, from its dasharray. */
const length = (c: Corners, i: number) => Number(c.dashes[i]!.array.split(" ")[0]);

/** How far along the path the middle of bracket i's dash is. */
function middle(c: Corners, i: number, w: number, h: number): number {
  const all = around(w, h);
  return (((length(c, i) / 2 - c.dashes[i]!.offset) % all) + all) % all;
}

/** The point at distance s along the path: from the top-left corner, clockwise. */
function pointAt(s: number, w: number, h: number): [number, number] {
  const e = FRAME_LINE / 2;
  const sw = w - FRAME_LINE;
  const sh = h - FRAME_LINE;
  if (s <= sw) return [e + s, e];
  if (s <= sw + sh) return [w - e, e + s - sw];
  if (s <= 2 * sw + sh) return [w - e - (s - sw - sh), h - e];
  return [e, h - e - (s - 2 * sw - sh)];
}

/** The four corners of the path, clockwise from the top left. */
const cornersOf = (w: number, h: number) => {
  const e = FRAME_LINE / 2;
  return [
    [e, e],
    [w - e, e],
    [w - e, h - e],
    [e, h - e],
  ];
};

const near = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]!) < 0.02);

describe("a frame's corner brackets", () => {
  for (const [name, w, h] of [
    ["wide", 400, 60],
    ["tall", 48, 320],
    ["small", 24, 30],
  ] as const) {
    it(`puts each bracket on its real corner at rest, on a ${name} box`, () => {
      const c = cornerDashes(w, h, null)!;
      expect(c.d).toBe(`M0.75 0.75H${w - 0.75}V${h - 0.75}H0.75Z`);
      const want = cornersOf(w, h);
      for (let i = 0; i < 4; i++) {
        expect(near(pointAt(middle(c, i, w, h), w, h), want[i]!)).toBe(true);
        // One dash per lap of the path: the gap is the rest of it.
        const [dash, gap] = c.dashes[i]!.array.split(" ").map(Number);
        expect(dash! + gap!).toBeCloseTo(around(w, h), 1);
      }
      // Places on corners give the same frame: each bracket on a corner.
      const lap = cornerDashes(w, h, [24, 24, 24, 24])!;
      const mids = [0, 1, 2, 3].map((i) => pointAt(middle(lap, i, w, h), w, h));
      for (const corner of want) expect(mids.some((m) => near(m, corner))).toBe(true);
    });
  }

  it("keeps the full arm on a large box, and shortens it on a small one so two brackets never meet", () => {
    const wide = cornerDashes(400, 60, null)!;
    expect(length(wide, 0)).toBe(CORNER_ARM * 2);
    // Under 40 px on a side, each arm is a quarter of the shorter side at most.
    const small = cornerDashes(24, 30, null)!;
    const side = 24 - FRAME_LINE;
    expect(length(small, 0)).toBeCloseTo(side / 2, 1);
    // Two brackets on the short side leave half of it clear.
    expect(2 * length(small, 0)).toBeLessThanOrEqual(side);
    const tall = cornerDashes(36, 320, null)!;
    expect(length(tall, 0)).toBeCloseTo((36 - FRAME_LINE) / 2, 1);
  });

  it("moves a bracket part way along a side by the same part of the box's side", () => {
    const w = 400;
    const h = 60;
    // Half way through a hop: each bracket is in the middle of the side after its corner.
    const c = cornerDashes(w, h, [12, 12, 12, 12])!;
    const sw = w - FRAME_LINE;
    const sh = h - FRAME_LINE;
    expect(middle(c, 0, w, h)).toBeCloseTo(sw / 2, 1);
    expect(middle(c, 1, w, h)).toBeCloseTo(sw + sh / 2, 1);
    expect(middle(c, 2, w, h)).toBeCloseTo(sw + sh + sw / 2, 1);
    expect(middle(c, 3, w, h)).toBeCloseTo(2 * sw + sh + sh / 2, 1);
    // A quarter of the way on the left side goes round to the top-left corner's side.
    const back = cornerDashes(w, h, [0, 0, 0, 6])!;
    expect(middle(back, 3, w, h)).toBeCloseTo(2 * sw + sh + sh / 4, 1);
  });

  it("draws nothing on a box too small to hold the line", () => {
    expect(cornerDashes(1, 40, null)).toBeNull();
    expect(cornerDashes(40, 0, null)).toBeNull();
  });

  it("tells when every bracket sits on a corner", () => {
    expect(onCorners(null)).toBe(true);
    expect(onCorners([0, 24, 48, 72])).toBe(true);
    expect(onCorners([0, 0, 0, 12.5])).toBe(false);
  });
});
