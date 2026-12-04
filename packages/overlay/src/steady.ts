// The words of a working run's one step line, held steady. The agent's
// live step comes and goes: a tool call shows ("Reading Header.tsx"),
// then for a moment there is none, then the next one shows. Shown as it
// comes, the line jumps from the live words to the logged step and back,
// and quick calls strobe. So the line keeps the last live words until the
// next live words, or the end of the run, take their place, and each
// phrase stays for at least STEP_HOLD_MS. The chat's line and the frame's
// label read the same words. A pure class with the time as an argument,
// so the tests need no timers.

import type { RunId } from "@onsite/core";

/** The shortest time that a phrase of the step line stays before the next one takes its place, in milliseconds. */
export const STEP_HOLD_MS = 600;

/** What a working run reads now. */
export interface StepNow {
  run: RunId;
  /** What the run does now that the log does not show yet (liveStepText), or "". */
  live: string;
  /**
   * False when the live words must not stay after they go, such as
   * "Waiting for Claude · 0:45": its time stops being true once data comes.
   * Default true.
   */
  lasts?: boolean;
  /** The words from the log when no live step came yet in this run, such as "Reading Header.tsx" or "Working…". */
  logged: string;
}

interface Held {
  /** The words that the line shows. */
  text: string;
  /** When those words came, in milliseconds. */
  at: number;
  /** The newest live words of the run that last, or "" before the first live step. */
  live: string;
  /** The words that the line would show now with no hold. */
  want: string;
}

export class SteadySteps {
  private readonly held = new Map<RunId, Held>();

  /**
   * The words of each working run's step line now. A run that no longer
   * works is forgotten, so its next run starts again from its log.
   */
  update(runs: readonly StepNow[], now: number): Map<RunId, string> {
    const out = new Map<RunId, string>();
    const working = new Set(runs.map((r) => r.run));
    for (const run of [...this.held.keys()]) if (!working.has(run)) this.held.delete(run);
    for (const r of runs) {
      const had = this.held.get(r.run);
      const live = r.live && r.lasts !== false ? r.live : (had?.live ?? "");
      // Between two live steps the last live words stay; only before the first one does the log speak.
      const want = r.live || live || r.logged;
      if (!had) {
        this.held.set(r.run, { text: want, at: now, live, want });
      } else {
        had.live = live;
        had.want = want;
        if (want !== had.text && now - had.at >= STEP_HOLD_MS) {
          had.text = want;
          had.at = now;
        }
      }
      out.set(r.run, this.held.get(r.run)!.text);
    }
    return out;
  }

  /**
   * When a held phrase may give way to newer words, in milliseconds, or 0
   * when every line shows what it wants. The overlay draws again then, and
   * the newest words win.
   */
  due(): number {
    let next = 0;
    for (const h of this.held.values()) {
      if (h.want === h.text) continue;
      const at = h.at + STEP_HOLD_MS;
      if (!next || at < next) next = at;
    }
    return next;
  }
}
