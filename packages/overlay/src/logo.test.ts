// @vitest-environment happy-dom
// The logo while a run works: each rule's places over time, the
// settle onto the corners, the loop that stops at rest, and the Motion
// setting behind reducedMotion().
import { afterEach, describe, expect, it, vi } from "vitest";
import { h, morph, reducedMotion, setMotion } from "./dom.ts";
import {
  type Clock,
  corners,
  dashOffset,
  ease,
  LogoMotion,
  logoMark,
  motionFrom,
  newTravel,
  SIDE,
  stepTravel,
  TRAVEL,
  type Travel,
  type TravelRule,
  workingFrom,
} from "./logo.ts";

/** Steps the motion for ms milliseconds in frames of dt, and returns true if it came to rest. */
function run(s: Travel, ms: number, working: boolean, dt = 10): boolean {
  let rests = false;
  for (let t = 0; t < ms; t += dt) rests = stepTravel(s, dt, working);
  return rests;
}

/** True when the four brackets sit on the four corners: the logo as it is at rest. */
const formed = (s: Travel) => {
  const c = corners(s);
  return c.every((x) => x !== null) && new Set(c).size === 4;
};

describe("the motion's rules", () => {
  it("eases in and out from 0 to 1", () => {
    expect(ease(0)).toBe(0);
    expect(ease(0.5)).toBe(0.5);
    expect(ease(1)).toBe(1);
    for (let t = 0; t < 1; t += 0.05) expect(ease(t + 0.05)).toBeGreaterThan(ease(t));
  });

  it("puts each bracket on its own corner at rest, and moves it clockwise with a negative dash offset", () => {
    expect([0, 1, 2, 3].map((i) => dashOffset(0, i))).toEqual([0, -24, -48, -72]);
    expect(dashOffset(12, 0)).toBe(-12);
    // A bracket past the last corner comes round to the start of the path.
    expect(dashOffset(30, 3)).toBe(-6);
    expect(dashOffset(96, 1)).toBe(-24);
    expect(corners(null)).toEqual([0, 1, 2, 3]);
  });

  it("hops: all four rest 420 ms, slide to the next corner together in 380 ms, and rest there", () => {
    const s = newTravel("hops");
    run(s, TRAVEL.hopRest - 10, true);
    expect(s.p).toEqual([0, 0, 0, 0]);
    run(s, 10, true);
    expect(s.phase).toBe("move");
    // Half way through the move: ease(0.5) is 0.5, so half a side.
    run(s, TRAVEL.hopMove / 2, true);
    for (const p of s.p) expect(p).toBeCloseTo(SIDE / 2, 5);
    expect(corners(s)).toEqual([null, null, null, null]);
    run(s, TRAVEL.hopMove / 2, true);
    expect(s.p).toEqual([24, 24, 24, 24]);
    expect(s.phase).toBe("rest");
    // Each bracket is one corner on: the logo forms again.
    expect(corners(s)).toEqual([1, 2, 3, 0]);
    // Four hops go round the square once.
    run(s, 3 * (TRAVEL.hopRest + TRAVEL.hopMove) + 30, true);
    expect(corners(s)).toEqual([0, 1, 2, 3]);
    expect(s.p.every((p) => p >= 0 && p < 96)).toBe(true);
  });

  it("relay: one bracket at a time runs to the next corner in 260 ms, with 70 ms between, the one behind next", () => {
    const s = newTravel("relay");
    run(s, TRAVEL.relayGap, true);
    expect(s.movers).toEqual([0]);
    run(s, TRAVEL.relayRun / 2, true);
    expect(s.p[0]).toBeCloseTo(12, 5);
    expect(s.p.slice(1)).toEqual([0, 0, 0]);
    run(s, TRAVEL.relayRun / 2, true);
    expect(s.p).toEqual([24, 0, 0, 0]);
    // The top left corner is empty, and two brackets share the top right one.
    expect(corners(s)).toEqual([1, 1, 2, 3]);
    const order: number[] = [0];
    for (let n = 0; n < 7; n++) {
      run(s, TRAVEL.relayGap, true);
      order.push(s.movers[0]!);
      run(s, TRAVEL.relayRun, true);
    }
    expect(order).toEqual([0, 3, 2, 1, 0, 3, 2, 1]);
    // Two laps: each bracket ran twice.
    expect(s.p).toEqual([48, 48, 48, 48]);
    expect(formed(s)).toBe(true);
  });

  it("hops settle: the brackets finish the move they are in, and stop on the corners", () => {
    const s = newTravel("hops");
    run(s, TRAVEL.hopRest + 100, true);
    expect(s.phase).toBe("move");
    let t = 0;
    while (!stepTravel(s, 10, false)) {
      t += 10;
      expect(t).toBeLessThan(TRAVEL.hopMove + 20);
    }
    expect(s.p).toEqual([24, 24, 24, 24]);
    expect(formed(s)).toBe(true);
    // At rest, a stop is at once.
    const r = newTravel("hops");
    run(r, 100, true);
    expect(stepTravel(r, 10, false)).toBe(true);
  });

  it("relay settle: the brackets that did not run in this lap run together, so no corner stays empty", () => {
    const s = newTravel("relay");
    run(s, TRAVEL.relayGap + TRAVEL.relayRun, true);
    expect(corners(s)).toEqual([1, 1, 2, 3]);
    expect(stepTravel(s, 10, false)).toBe(false);
    expect(s.movers).toEqual([3, 2, 1]);
    run(s, TRAVEL.relayRun / 2, false);
    expect(corners(s)).toEqual([1, null, null, null]);
    run(s, TRAVEL.relayRun / 2, false);
    expect(s.p).toEqual([24, 24, 24, 24]);
    expect(stepTravel(s, 10, false)).toBe(true);
    expect(formed(s)).toBe(true);
  });

  it("never rests mid-edge or with an empty corner, whenever the run ends", () => {
    for (const rule of ["hops", "relay"] as TravelRule[]) {
      for (let stop = 0; stop < 4000; stop += 37) {
        const s = newTravel(rule);
        run(s, stop, true, 16);
        let t = 0;
        while (!stepTravel(s, 16, false)) {
          t += 16;
          // At most the move it is in, and in the relay one more run for the rest of the lap, plus a frame for each phase.
          expect(t, `${rule} after ${stop} ms`).toBeLessThan(rule === "hops" ? 380 + 3 * 16 : 2 * 260 + 5 * 16);
        }
        expect(formed(s), `${rule} after ${stop} ms`).toBe(true);
      }
    }
  });
});

/** A frame clock that a test drives. */
function fakeClock() {
  let next = 1;
  const queue = new Map<number, (now: number) => void>();
  let now = 1000;
  const clock: Clock = {
    request: (cb) => {
      queue.set(next, cb);
      return next++;
    },
    cancel: (id) => void queue.delete(id),
  };
  return {
    clock,
    get pending() {
      return queue.size;
    },
    /** Runs frames of dt ms for ms milliseconds, or until none is scheduled. */
    frames(ms: number, dt = 16) {
      for (let t = 0; t < ms && queue.size; t += dt) {
        now += dt;
        const cbs = [...queue.values()];
        queue.clear();
        for (const cb of cbs) cb(now);
      }
    },
  };
}

describe("the logo motion on the page", () => {
  const page = () => {
    const root = h("div", null);
    root.append(h("button", { class: "dock" }, logoMark(26, 2.8, false)));
    document.body.append(root);
    return root;
  };
  const offsets = (root: Element) =>
    [...root.querySelectorAll("svg[data-logo] path")].map((p) =>
      (p as SVGElement).style.getPropertyValue("stroke-dashoffset"),
    );

  afterEach(() => {
    document.body.replaceChildren();
  });

  it("is a keyed mark with four dashed brackets that the motion finds", () => {
    const m = logoMark(26, 2.8, true);
    expect(m.getAttribute("data-key")).toBe("logo");
    expect(m.hasAttribute("data-logo")).toBe(true);
    const paths = [...m.querySelectorAll("path")];
    expect(paths.map((p) => p.getAttribute("stroke-dashoffset"))).toEqual(["0", "-24", "-48", "-72"]);
    expect(paths.every((p) => p.getAttribute("stroke-dasharray") === "12 84")).toBe(true);
    expect(m.querySelector(".dotpulse")).not.toBeNull();
    expect(logoMark(26, 2.8, false).querySelector(".dotpulse")).toBeNull();
  });

  it("runs one frame loop while a run works, sets the dashes, and stops on the corners when the run ends", () => {
    const root = page();
    const f = fakeClock();
    const logo = new LogoMotion(root, f.clock);
    logo.paint();
    // Idle: nothing scheduled.
    logo.update(false, "hops", false);
    expect(logo.moving).toBe(false);
    expect(f.pending).toBe(0);
    logo.update(true, "hops", false);
    expect(logo.moving).toBe(true);
    expect(logo.pulse).toBe(false);
    // One loop, however often the overlay renders.
    logo.update(true, "hops", false);
    expect(f.pending).toBe(1);
    f.frames(TRAVEL.hopRest + 200);
    const mid = offsets(root).map(Number);
    expect(mid.every((x) => x < 0)).toBe(true);
    expect(mid[0]! % 24).not.toBe(0);
    // The run ends: the hop finishes, the loop stops, and the dashes are back on the attributes' corners.
    logo.update(false, "hops", false);
    f.frames(1000);
    expect(logo.moving).toBe(false);
    expect(f.pending).toBe(0);
    expect(logo.places).toBeNull();
    expect(offsets(root)).toEqual(["", "", "", ""]);
  });

  it("keeps the dashes that it set when a render morphs the logo", () => {
    const root = page();
    const f = fakeClock();
    const logo = new LogoMotion(root, f.clock);
    logo.paint();
    logo.update(true, "relay", false);
    f.frames(TRAVEL.relayGap + 100);
    const before = offsets(root);
    expect(before[0]).not.toBe("");
    const live = root.querySelector("svg[data-logo]")!;
    morph(live, logoMark(26, 2.8, false));
    expect(root.querySelector("svg[data-logo]")).toBe(live);
    expect(offsets(root)).toEqual(before);
    logo.stop();
  });

  it("puts a new logo in place at once on paint, such as after a render built it", () => {
    const root = page();
    const f = fakeClock();
    const logo = new LogoMotion(root, f.clock);
    logo.paint();
    logo.update(true, "hops", false);
    f.frames(TRAVEL.hopRest + 100);
    const now = offsets(root);
    root.append(h("div", { class: "dockpill" }, logoMark(26, 2.8, false)));
    logo.paint();
    expect(offsets(root)).toEqual([...now, ...now]);
    logo.stop();
  });

  it("gives a follower the brackets' places on its clock, and goes on for it with no logo on the page", () => {
    const f = fakeClock();
    // No logo shows, such as while the icon is hidden.
    const root = h("div", null);
    const logo = new LogoMotion(root, f.clock);
    const got: Array<readonly number[] | null> = [];
    let active = true;
    logo.follow({ draw: (p) => got.push(p), active: () => active });
    logo.paint();
    logo.update(true, "hops", false);
    f.frames(TRAVEL.hopRest + 100);
    // Part way through the hop: every bracket has left its corner by the same amount.
    const mid = got.at(-1)!;
    expect(mid[0]).toBeGreaterThan(0);
    expect(mid[0]).toBeLessThan(SIDE);
    expect(new Set(mid).size).toBe(1);
    // The run ends: the hop finishes, and the follower gets the rest.
    logo.update(false, "hops", false);
    f.frames(1000);
    expect(got.at(-1)).toBeNull();
    // With no follower that shows and no logo, the motion waits.
    active = false;
    logo.update(true, "hops", false);
    f.frames(TRAVEL.hopRest + 100);
    expect(f.pending).toBe(0);
    logo.stop();
  });

  it("schedules nothing for Pulse or reduced motion: the dot pulses instead", () => {
    const root = page();
    const f = fakeClock();
    const logo = new LogoMotion(root, f.clock);
    logo.paint();
    logo.update(true, "pulse", false);
    expect(logo.pulse).toBe(true);
    expect(f.pending).toBe(0);
    logo.update(true, "relay", true);
    expect(logo.pulse).toBe(true);
    expect(f.pending).toBe(0);
    logo.update(false, "relay", true);
    expect(logo.pulse).toBe(false);
  });

  it("puts the brackets back on the corners at once when reduced motion turns on during a run", () => {
    const root = page();
    const f = fakeClock();
    const logo = new LogoMotion(root, f.clock);
    logo.paint();
    logo.update(true, "hops", false);
    f.frames(TRAVEL.hopRest + 100);
    logo.update(true, "hops", true);
    expect(offsets(root)).toEqual(["", "", "", ""]);
    f.frames(100);
    expect(logo.moving).toBe(false);
  });

  it("starts the new rule from the corners when the rule changes during a run", () => {
    const root = page();
    const f = fakeClock();
    const logo = new LogoMotion(root, f.clock);
    logo.paint();
    logo.update(true, "hops", false);
    f.frames(TRAVEL.hopRest + 100);
    logo.update(true, "relay", false);
    // The hop finishes first, then the relay starts.
    f.frames(TRAVEL.hopMove + 100);
    expect(logo.moving).toBe(true);
    expect(logo.places).not.toBeNull();
    logo.update(false, "relay", false);
    f.frames(2000);
    expect(logo.moving).toBe(false);
  });

  it("shows the pulse after a switch to Pulse only once the brackets sit on their corners", () => {
    const root = page();
    const f = fakeClock();
    let rests = 0;
    const logo = new LogoMotion(root, f.clock, () => rests++);
    logo.paint();
    logo.update(true, "hops", false);
    // Into the first hop: the brackets are between two corners.
    f.frames(TRAVEL.hopRest + 100);
    logo.update(true, "pulse", false);
    expect(logo.places).not.toBeNull();
    expect(logo.pulse).toBe(false);
    expect(rests).toBe(0);
    // The hop ends on the next corners: the motion stops, and the overlay draws the pulse.
    f.frames(TRAVEL.hopMove + 100);
    expect(logo.moving).toBe(false);
    expect(offsets(root)).toEqual(["", "", "", ""]);
    expect(logo.pulse).toBe(true);
    expect(rests).toBe(1);
    // A run that ends while the brackets move calls nothing: no pulse is due.
    logo.update(true, "relay", false);
    f.frames(TRAVEL.relayRun / 2);
    logo.update(false, "relay", false);
    f.frames(2000);
    expect(logo.pulse).toBe(false);
    expect(rests).toBe(1);
  });

  it("waits while no logo shows, such as with the icon hidden, and goes on at the next render", () => {
    const root = h("div", null);
    const f = fakeClock();
    const logo = new LogoMotion(root, f.clock);
    logo.paint();
    logo.update(true, "hops", false);
    f.frames(100);
    expect(f.pending).toBe(0);
    root.append(logoMark(26, 2.8, false));
    document.body.append(root);
    logo.update(true, "hops", false);
    logo.paint();
    expect(f.pending).toBe(1);
    logo.stop();
  });
});

describe("the Motion setting", () => {
  const system = (reduce: boolean) =>
    vi
      .spyOn(window, "matchMedia")
      .mockImplementation(
        (q: string) =>
          ({ matches: reduce && q.includes("reduce"), addEventListener() {}, removeEventListener() {} }) as never,
      );

  afterEach(() => {
    setMotion("system");
    vi.restoreAllMocks();
  });

  it("System follows prefers-reduced-motion; Full and Reduced do not", () => {
    system(true);
    expect(reducedMotion()).toBe(true);
    setMotion("full");
    expect(reducedMotion()).toBe(false);
    setMotion("reduce");
    expect(reducedMotion()).toBe(true);
    vi.restoreAllMocks();
    system(false);
    setMotion("system");
    expect(reducedMotion()).toBe(false);
    setMotion("reduce");
    expect(reducedMotion()).toBe(true);
    setMotion("full");
    expect(reducedMotion()).toBe(false);
  });

  it("reads a stored choice, and the default for anything else", () => {
    expect(workingFrom("relay")).toBe("relay");
    expect(workingFrom("pulse")).toBe("pulse");
    expect(workingFrom("snake")).toBe("hops");
    expect(workingFrom(null)).toBe("hops");
    expect(motionFrom("reduce")).toBe("reduce");
    expect(motionFrom("full")).toBe("full");
    expect(motionFrom("slow")).toBe("system");
    expect(motionFrom(undefined)).toBe("system");
  });
});
