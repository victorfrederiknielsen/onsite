// The take that a new ask builds on (T-022). The core picks by the same
// rule when an ask names no base (core.ts, submit; ADR 0007).

import type { TakeId, TakeView, ThreadState } from "@onsite/core";
import { fileOf, takeName } from "./words.ts";

/** The take that a new ask builds on, and how the overlay found it. */
export interface Base {
  take: TakeView;
  /**
   * The asks whose shown takes serve the selected elements' files. More
   * than 1 means the selection spans asks, and the base is the newest
   * usable one. 0 means no shown take serves them: the base is the take
   * shown last.
   */
  asks: number;
}

/**
 * The take that a new ask builds on:
 *
 * 1. The shown take that serves the selected elements' files. A file's take
 *    is the newest shown take that holds it; an older take that holds it
 *    too is covered and serves nothing (T-019). With takes of more than one
 *    ask, the newest wins.
 * 2. When no shown take holds those files: the take shown last.
 *
 * An ask that waits in the queue builds only on a take of a finished run
 * (T-021): not of the working run, nor of an ask that waits. When only
 * such takes serve the selection, it starts from the disk: undefined.
 */
export function pickBase(
  s: Pick<ThreadState, "takes" | "showing" | "shown" | "running" | "queue">,
  stamps: readonly string[],
): Base | undefined {
  const take = (id: TakeId) => s.takes.find((t) => t.id === id);
  const usable = (t: TakeView | undefined): t is TakeView =>
    t?.state === "open" && t.of !== s.running && !s.queue?.includes(t.of);
  const showing = s.showing.flatMap((id) => {
    const t = take(id);
    return t?.state === "open" ? [t] : [];
  });
  const serving = new Set<TakeView>();
  for (const src of stamps) {
    const file = src ? fileOf(src) : "";
    const t = file ? showing.findLast((x) => x.files.some((f) => f.path === file)) : undefined;
    if (t) serving.add(t);
  }
  if (serving.size > 0) {
    const t = showing.filter((x) => serving.has(x)).findLast(usable);
    return t ? { take: t, asks: new Set([...serving].map((x) => x.of)).size } : undefined;
  }
  const shown = s.shown ? take(s.shown) : undefined;
  return usable(shown) ? { take: shown, asks: 0 } : undefined;
}

/**
 * The composer's words for the base (T-022). When the selected elements
 * show takes of more than one ask, the words always name the ask, and say
 * when the base is the newer ask's take:
 *
 * - idle: "On Take 2 of ask 3, the newer ask"; else "On Take 2".
 * - queued: "it builds on Take 2 of ask 3"; else "it builds on Take 2".
 *
 * `name` is the take's name in the panel ("Take 2", or "Take 2 · ask 3").
 * `asks` holds the runs in thread order. `queued` is true while a run works.
 */
export function baseWords(b: Base, name: string, asks: readonly string[], queued: boolean): string {
  const k = asks.indexOf(b.take.of) + 1;
  const many = b.asks > 1 && k > 0;
  const label = many ? `${takeName(b.take.no)} of ask ${k}` : name;
  if (queued) return `it builds on ${label}`;
  return many ? `On ${label}, the newer ask` : `On ${label}`;
}
