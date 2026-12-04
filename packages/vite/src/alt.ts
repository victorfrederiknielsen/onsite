// The Alt view: the elements that the open takes changed, in the version of
// each file that the page shows now, grouped by the set of takes that
// changed them (contracts.ts, AltMarks).
//
// For each open take and file, it compares the take's file with its base:
// the base take's version of the file, else the disk. So a take that
// refines another take counts only its own changes. It moves the changed lines into the
// lines of the served version and maps them to stamps or selectors.

import type { AltMarks, OnsiteCore, TakeId } from "@onsite/core";
import { changedFrom, changedIn, diff, isCss, mapRange, marksOf, type Range } from "./marks.ts";

export interface AltInput {
  core: OnsiteCore;
  /** ThreadState.shown, for the answer. */
  shown: TakeId | "";
  /** The file as the page gets it now, by root-relative path: the shown takes', else the disk's; null when it does not exist. */
  served: (path: string) => string | null;
  /** The file on disk, by root-relative path, or null. */
  disk: (path: string) => string | null;
  /** Says whether a root-relative path is in the source folders. */
  inScope: (path: string) => boolean;
}

export function altMarks(o: AltInput): AltMarks {
  // mark key → the takes that change it, in the order they came.
  const marks = new Map<string, { stamp?: string; selector?: string; takes: TakeId[] }>();
  const add = (key: string, mark: { stamp?: string; selector?: string }, take: TakeId) => {
    const m = marks.get(key) ?? { ...mark, takes: [] };
    if (!m.takes.includes(take)) m.takes.push(take);
    marks.set(key, m);
  };
  for (const view of o.core.state().takes) {
    if (view.state !== "open") continue;
    const take = o.core.take(view.id);
    if (!take) continue;
    const base = take.base ? o.core.take(take.base) : undefined;
    for (const f of take.files) {
      if (f.after === null || !o.inScope(f.path)) continue;
      const content = f.after;
      const fromBase = base?.files.find((b) => b.path === f.path);
      const ref = fromBase ? fromBase.after : o.disk(f.path);
      if (ref === content) continue;
      const now = o.served(f.path);
      let ranges: Range[];
      let code: string;
      if (isCss(f.path)) {
        // A selector matches in any version: read the take's own rules.
        code = content;
        ranges = changedIn(ref ?? "", content);
      } else if (now === null) {
        continue; // a file that only this take adds is not in the page
      } else if (now === content) {
        // The page shows this take's version. A shown take whose file a
        // newer run's take covers goes to the branch below.
        code = now;
        ranges = changedIn(ref ?? "", now);
      } else if (ref === null) {
        // The take adds the file, and the page shows another version of it: the
        // whole file is the take's change. So the ask's frame holds that file in
        // every version, and does not shrink to what a newer version changed.
        code = now;
        ranges = changedIn("", now);
      } else {
        code = now;
        const toNow = diff(ref, now);
        ranges = changedFrom(ref, content).map((r) => mapRange(toNow, r));
      }
      const m = marksOf(f.path, code, ranges);
      for (const s of m.stamps) add(`s ${s}`, { stamp: s }, view.id);
      for (const s of m.selectors) add(`c ${s}`, { selector: s }, view.id);
    }
  }
  // Group the marks by the set of takes that change them.
  const groups = new Map<string, AltMarks["groups"][number]>();
  for (const m of marks.values()) {
    const key = m.takes.join(" ");
    let g = groups.get(key);
    if (!g) {
      g = { takes: m.takes, stamps: [], selectors: [] };
      groups.set(key, g);
    }
    if (m.stamp) g.stamps.push(m.stamp);
    if (m.selector) g.selectors.push(m.selector);
  }
  return { shown: o.shown, groups: [...groups.values()] };
}
