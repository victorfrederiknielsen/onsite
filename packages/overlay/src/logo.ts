// The logo while a run works. The four corner brackets of the mark
// move round its square, clockwise along the edge, by one of two rules:
// Corner hops or Relay. Each
// bracket is a 12-unit dash of one closed path round the square, 96 units
// long (icons.ts, mark). At rest each dash sits on a corner.
//
// The motion state lives here, outside the views. A render keeps the
// logo's SVG and never touches the dashes' inline style (dom.ts, morph).
// One rAF loop sets the dashes' offsets, and it stops when no run works and
// the brackets rest on the corners.

import type { MotionPref, WorkingLogo } from "@onsite/core";
import { svg } from "./dom.ts";
import { mark } from "./icons.ts";

/** The length of the path round the square, in the mark's units. */
export const PERIMETER = 96;
/** One side of the square: the way from one corner to the next. */
export const SIDE = 24;

/** The times of the two rules, in milliseconds (the mock at 1×). */
export const TRAVEL = {
  /** Corner hops: all four brackets slide to the next corner together. */
  hopMove: 380,
  /** Corner hops: then they rest there, so the logo forms again. */
  hopRest: 420,
  /** Relay: one bracket runs to the next corner. */
  relayRun: 260,
  /** Relay: the pause before the next bracket runs. */
  relayGap: 70,
} as const;

/** The longest step of one frame, so the first frame after a pause does not jump. */
const MAX_STEP = 64;

/** The order of the runs in one lap of the relay: the next bracket to run is the one behind. */
const RELAY_ORDER = [0, 3, 2, 1] as const;

const ALL = [0, 1, 2, 3] as const;

/** Eases in and out (cubic), as the mock does. */
export function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** A rule that moves the brackets. Pulse moves none. */
export type TravelRule = Exclude<WorkingLogo, "pulse">;

/**
 * The brackets' motion. `p[i]` is how far bracket i has gone from its own
 * corner, in units, from 0 to the perimeter. On a corner, p is a multiple
 * of SIDE. Each rule rests, then moves some brackets one side on, again
 * and again.
 */
export interface Travel {
  rule: TravelRule;
  p: [number, number, number, number];
  /** "rest": the brackets wait on the corners. "move": some of them go to the next corner. */
  phase: "rest" | "move";
  /** The time in this phase, in milliseconds. */
  e: number;
  /** The brackets that move in this phase. */
  movers: number[];
  /** Where each of the movers started, in the order of `movers`. */
  from: number[];
  /** The time of this move, in milliseconds. */
  ms: number;
  /** Relay: how many brackets have run in this lap, 0 to 3. */
  ran: number;
}

/** A new motion with the brackets on their corners. */
export function newTravel(rule: TravelRule): Travel {
  return { rule, p: [0, 0, 0, 0], phase: "rest", e: 0, movers: [], from: [], ms: 0, ran: 0 };
}

/** Starts a move of some brackets to their next corner, in ms milliseconds. */
function move(s: Travel, movers: readonly number[], ms: number) {
  s.phase = "move";
  s.e = 0;
  s.movers = [...movers];
  s.from = movers.map((i) => s.p[i]!);
  s.ms = ms;
}

/**
 * Moves the motion on by dt milliseconds. While `working` is false, the
 * brackets finish the move they are in and stop on the corners. In the
 * relay, the brackets that have not run in this lap then run together, so
 * no corner stays empty. Returns true once the brackets rest on the
 * corners and `working` is false.
 */
export function stepTravel(s: Travel, dt: number, working: boolean): boolean {
  s.e += dt;
  if (s.phase === "rest") {
    const hops = s.rule === "hops";
    if (!working) {
      s.e = 0;
      if (hops || s.ran === 0) return true;
      move(s, RELAY_ORDER.slice(s.ran), TRAVEL.relayRun);
      return false;
    }
    if (s.e >= (hops ? TRAVEL.hopRest : TRAVEL.relayGap)) {
      if (hops) move(s, ALL, TRAVEL.hopMove);
      else move(s, [RELAY_ORDER[s.ran]!], TRAVEL.relayRun);
    }
    return false;
  }
  const k = Math.min(1, s.e / s.ms);
  s.movers.forEach((i, j) => {
    s.p[i] = k >= 1 ? (s.from[j]! + SIDE) % PERIMETER : s.from[j]! + SIDE * ease(k);
  });
  if (k >= 1) {
    if (s.rule === "relay") s.ran = (s.ran + s.movers.length) % 4;
    s.phase = "rest";
    s.e = 0;
    s.movers = [];
    s.from = [];
  }
  return false;
}

/**
 * The corner of each bracket, 0 to 3 clockwise from the top left, or null
 * for a bracket between two corners.
 */
export function corners(s: Travel | null): Array<number | null> {
  return ALL.map((i) => {
    const p = s ? s.p[i] : 0;
    const n = p / SIDE;
    return Math.abs(n - Math.round(n)) < 1e-6 ? (Math.round(n) + i) % 4 : null;
  });
}

/** The dash offset that puts bracket i at place p. A negative offset moves the dash on along the path. */
export function dashOffset(p: number, i: number): number {
  const at = (((p + SIDE * i) % PERIMETER) + PERIMETER) % PERIMETER;
  return at === 0 ? 0 : -Math.round(at * 100) / 100;
}

/** True when the logo pulses instead of moving: a run works, and the rule is Pulse or the motion is reduced. */
export function pulses(working: boolean, rule: WorkingLogo, reduced: boolean): boolean {
  return working && (rule === "pulse" || reduced);
}

/** The choices of the Settings menu's "Working animation", in its order. Corner hops is the default. */
export const WORKING_LOGOS: readonly WorkingLogo[] = ["hops", "relay", "pulse"];

/** The choices of the Settings menu's "Motion", in its order. System is the default. */
export const MOTION_PREFS: readonly MotionPref[] = ["system", "full", "reduce"];

/** The working animation in v, or Corner hops for anything else. */
export function workingFrom(v: unknown): WorkingLogo {
  return typeof v === "string" && (WORKING_LOGOS as readonly string[]).includes(v) ? (v as WorkingLogo) : "hops";
}

/** The Motion setting in v, or System for anything else. */
export function motionFrom(v: unknown): MotionPref {
  return typeof v === "string" && (MOTION_PREFS as readonly string[]).includes(v) ? (v as MotionPref) : "system";
}

/**
 * The mark that moves while a run works: the dock shows it, and so does
 * anything else that shows the logo for a run, such as the toast's pill.
 * The logo motion finds it by `data-logo`. With `pulse`, the dot pulses.
 */
export function logoMark(size: number, stroke: number, pulse: boolean): SVGElement {
  return svg(mark(size, stroke, pulse, true));
}

/** The frame clock, so a test can drive the frames. */
export interface Clock {
  request(cb: (now: number) => void): number;
  cancel(id: number): void;
}

const browserClock: Clock = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
};

/** Something else that moves with the logo's brackets, such as the frames' corners. */
export interface LogoFollower {
  /** Takes the brackets' places on each draw that changes them, or null while they rest on their own corners. */
  draw(places: readonly number[] | null): void;
  /** True while it shows: the motion then goes on with no logo on the page. */
  active(): boolean;
}

/**
 * The logo motion of one overlay. The overlay tells it the state on each
 * render (update) and calls paint after the render, so a new logo gets the
 * dashes' place at once.
 */
export class LogoMotion {
  private travel: Travel | null = null;
  private working = false;
  private rule: WorkingLogo = "hops";
  private reduced = false;
  private raf = 0;
  private last = 0;
  private logos: Element[] = [];
  /** The places that the last draw set on the page. */
  private drawn = "";
  private follower: LogoFollower | null = null;

  /**
   * @param rest Called when the brackets come to rest on their corners and
   *   the dot should pulse: the overlay draws the pulse then.
   */
  constructor(
    private readonly root: ParentNode,
    private readonly clock: Clock = browserClock,
    private readonly rest: () => void = () => {},
  ) {}

  /**
   * True while the logo shows the dot pulse: a run works, the rule is Pulse
   * or the motion is reduced, and the brackets sit on their corners. After
   * a switch to Pulse, the pulse waits for the move to end.
   */
  get pulse(): boolean {
    return pulses(this.working, this.rule, this.reduced) && !this.travel;
  }

  /** True while a frame is scheduled. Nothing is scheduled while the logo rests. */
  get moving(): boolean {
    return this.raf !== 0;
  }

  /** The brackets' places, or null while they rest on their own corners. */
  get places(): readonly number[] | null {
    return this.travel ? [...this.travel.p] : null;
  }

  /**
   * Follows the overlay's state: whether a run works, the rule, and reduced
   * motion. A run that works starts the motion; a run that ends lets it
   * settle on the corners. With reduced motion, the brackets go back to the
   * corners at once.
   */
  update(working: boolean, rule: WorkingLogo, reduced: boolean) {
    this.working = working;
    this.rule = rule;
    this.reduced = reduced;
    if (reduced && this.travel) {
      this.travel = null;
      this.draw();
    }
    const want = this.wanted();
    if (want && !this.travel) this.travel = newTravel(want);
    if (this.travel && !this.raf) {
      this.last = 0;
      this.raf = this.clock.request(this.tick);
    }
  }

  /**
   * Lets something else move with the brackets, on the same clock: it gets
   * their places on each draw. So the frames' corners hop with the logo.
   */
  follow(f: LogoFollower | null) {
    this.follower = f;
  }

  /** Finds the logos on the page again and puts their dashes in place. The overlay calls it after each render. */
  paint() {
    this.logos = [...this.root.querySelectorAll("svg[data-logo]")];
    this.draw(true);
  }

  /** Stops the loop and puts the brackets back on the corners. */
  stop() {
    if (this.raf) this.clock.cancel(this.raf);
    this.raf = 0;
    this.travel = null;
    this.draw();
  }

  /** The rule that moves the brackets now, or null when none does. */
  private wanted(): TravelRule | null {
    return this.working && !this.reduced && this.rule !== "pulse" ? this.rule : null;
  }

  private readonly tick = (now: number) => {
    this.raf = 0;
    const s = this.travel;
    if (!s) return;
    // Nothing shows the motion, such as while the icon is hidden and no frame moves: it waits for the next render.
    if (!this.logos.some((l) => l.isConnected) && !this.follower?.active()) return;
    const dt = this.last ? Math.min(MAX_STEP, Math.max(0, now - this.last)) : 0;
    this.last = now;
    const want = this.wanted();
    if (stepTravel(s, dt, want === s.rule)) {
      // The rule changed while a run works: the new rule starts from the corners.
      this.travel = want ? newTravel(want) : null;
    }
    this.draw();
    if (this.travel) this.raf = this.clock.request(this.tick);
    else if (this.pulse) this.rest();
  };

  private draw(force = false) {
    const s = this.travel;
    // While the brackets rest between two moves, the frame changes nothing on the page.
    const now = s ? s.p.join(" ") : "";
    if (now === this.drawn && !force) return;
    this.drawn = now;
    for (const logo of this.logos) {
      logo.querySelectorAll<SVGElement>("path").forEach((el, i) => {
        if (s) el.style.setProperty("stroke-dashoffset", String(dashOffset(s.p[i] ?? 0, i)));
        else el.style.removeProperty("stroke-dashoffset");
      });
    }
    this.follower?.draw(s ? [...s.p] : null);
  }
}
