import type { TakeView, ThreadState } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { baseWords, pickBase } from "./base.ts";

const CARD = "src/Card.tsx";
const CHART = "src/Chart.tsx";
const CSS = "src/styles.css";
const at = (file: string) => `${file}:4:7`;

const take = (id: string, files: string[], state: TakeView["state"] = "open"): TakeView => ({
  id,
  no: Number(id.split("-")[1]),
  version: 1,
  line: id,
  of: id.split("-")[0]!,
  state,
  files: files.map((path) => ({ path, status: "changed", added: 1, removed: 1 })),
});

type S = Pick<ThreadState, "takes" | "showing" | "shown" | "running" | "queue">;

/** Ask r1 shows its take 2 on the card, ask r2 shows its take 1 on the chart; r2 shows last. */
const two = (over: Partial<S> = {}): S => ({
  takes: [take("r1-1", [CARD]), take("r1-2", [CARD, CSS]), take("r2-1", [CHART])],
  showing: ["r1-2", "r2-1"],
  shown: "r2-1",
  running: [],
  ...over,
});

describe("the take that a new ask builds on", () => {
  it("is the shown take that serves the selected element's file, not the take shown last", () => {
    expect(pickBase(two(), [at(CARD)])).toMatchObject({ take: { id: "r1-2" }, asks: 1 });
    expect(pickBase(two(), [at(CHART)])).toMatchObject({ take: { id: "r2-1" }, asks: 1 });
  });

  it("is the newer ask's take when the selected elements show takes of two asks", () => {
    expect(pickBase(two({ shown: "r1-2" }), [at(CHART), at(CARD)])).toMatchObject({
      take: { id: "r2-1" },
      asks: 2,
    });
  });

  it("is the take shown last when no shown take holds a selected element's file, or nothing is selected", () => {
    expect(pickBase(two(), ["src/App.tsx:1:1"])).toMatchObject({ take: { id: "r2-1" }, asks: 0 });
    expect(pickBase(two({ shown: "r1-2" }), [])).toMatchObject({ take: { id: "r1-2" }, asks: 0 });
    expect(pickBase(two(), [""])).toMatchObject({ take: { id: "r2-1" }, asks: 0 });
    expect(pickBase(two({ showing: [], shown: "" }), [at(CARD)])).toBeUndefined();
  });

  it("skips a covered take: a newer shown take that holds the file serves it", () => {
    const s = two({ takes: [take("r1-1", [CARD]), take("r2-1", [CARD, CHART])], showing: ["r1-1", "r2-1"] });
    expect(pickBase(s, [at(CARD)])).toMatchObject({ take: { id: "r2-1" }, asks: 1 });
  });

  it("reads a file name with a colon", () => {
    const s = two({ takes: [take("r1-1", ["src/a:b.tsx"]), take("r2-1", [CHART])], showing: ["r1-1", "r2-1"] });
    expect(pickBase(s, ["src/a:b.tsx:3:5"])?.take.id).toBe("r1-1");
  });

  describe("for an ask that waits in the queue", () => {
    // r2 works; r3 waits.
    const queued = (over: Partial<S> = {}) => two({ running: ["r2"], queue: ["r3"], ...over });

    it("is a finished run's take that serves the selection", () => {
      expect(pickBase(queued(), [at(CARD)])).toMatchObject({ take: { id: "r1-2" }, asks: 1 });
    });

    it("is none when only the working run's take serves the selection, even with a finished take shown last", () => {
      expect(pickBase(queued({ shown: "r1-2" }), [at(CHART)])).toBeUndefined();
    });

    it("is the finished run's take when the selection spans it and the working run's take", () => {
      expect(pickBase(queued(), [at(CHART), at(CARD)])).toMatchObject({ take: { id: "r1-2" }, asks: 2 });
    });

    it("is none when a covered finished take holds the file: the working run's take serves it", () => {
      const s = queued({ takes: [take("r1-1", [CARD]), take("r2-1", [CARD])], showing: ["r1-1", "r2-1"] });
      expect(pickBase(s, [at(CARD)])).toBeUndefined();
    });

    it("falls back to the take shown last only when it is a finished run's", () => {
      expect(pickBase(queued({ shown: "r1-2" }), [])).toMatchObject({ take: { id: "r1-2" }, asks: 0 });
      expect(pickBase(queued(), [])).toBeUndefined();
      const waiting = queued({ takes: [...two().takes, take("r3-1", [CSS])], shown: "r3-1" });
      expect(pickBase(waiting, [])).toBeUndefined();
    });
  });
});

describe("the composer's words for the base", () => {
  const asks = (run: string) => ({ r1: "Budget", r2: "Chart", r3: "Header" })[run] ?? "";
  const b = (id: string, n: number) => ({ take: take(id, []), asks: n });

  it("names the take as the panel does when one ask serves the selection", () => {
    expect(baseWords(b("r1-2", 1), "Take 2 · Budget", asks, false)).toBe("On Take 2 · Budget");
    expect(baseWords(b("r1-2", 0), "Take 2", asks, true)).toBe("it builds on Take 2");
  });

  it("names the ask, and says it is the newer one, when the selection spans asks", () => {
    expect(baseWords(b("r3-2", 2), "Take 2", asks, false)).toBe("On Take 2 of Header, the newer ask");
    expect(baseWords(b("r1-1", 2), "Take 1", asks, true)).toBe("it builds on Take 1 of Budget");
  });
});
