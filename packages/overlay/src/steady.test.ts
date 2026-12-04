import { describe, expect, it } from "vitest";
import { STEP_HOLD_MS, SteadySteps } from "./steady.ts";

describe("the step line's steady words", () => {
  const run = "r1";

  it("reads the log until the first live step, then keeps the last live words between two live steps", () => {
    const s = new SteadySteps();
    expect(s.update([{ run, live: "", logged: "Working…" }], 0).get(run)).toBe("Working…");
    expect(s.update([{ run, live: "Reading A.tsx", logged: "Working…" }], 1000).get(run)).toBe("Reading A.tsx");
    // The call ends and lands in the log: no live step. The live words stay, never the logged step.
    expect(s.update([{ run, live: "", logged: "Reading A.tsx (log)" }], 2000).get(run)).toBe("Reading A.tsx");
    expect(s.update([{ run, live: "", logged: "Reading A.tsx (log)" }], 5000).get(run)).toBe("Reading A.tsx");
    expect(s.due()).toBe(0);
    expect(s.update([{ run, live: "Reading B.tsx", logged: "x" }], 6000).get(run)).toBe("Reading B.tsx");
  });

  it("keeps each phrase for at least STEP_HOLD_MS, and the newest words win after it", () => {
    const s = new SteadySteps();
    s.update([{ run, live: "Reading A.tsx", logged: "" }], 0);
    // Two steps 100 ms apart: the first stays its while.
    expect(s.update([{ run, live: "Reading B.tsx", logged: "" }], 100).get(run)).toBe("Reading A.tsx");
    expect(s.due()).toBe(STEP_HOLD_MS);
    expect(s.update([{ run, live: "Reading C.tsx", logged: "" }], 400).get(run)).toBe("Reading A.tsx");
    expect(s.update([{ run, live: "Reading C.tsx", logged: "" }], STEP_HOLD_MS).get(run)).toBe("Reading C.tsx");
    expect(s.due()).toBe(0);
  });

  it("drops words that do not last once they go, such as the time that the run waits for Claude", () => {
    const s = new SteadySteps();
    s.update([{ run, live: "Thinking…", logged: "" }], 0);
    s.update([{ run, live: "Waiting for Claude · 0:30", lasts: false, logged: "" }], 1000);
    // Data comes with no step: the last words that last come back, not the frozen time.
    expect(s.update([{ run, live: "", logged: "Reading A.tsx" }], 2000).get(run)).toBe("Thinking…");
  });

  it("forgets a run that ends, so its next run starts from its log", () => {
    const s = new SteadySteps();
    s.update([{ run, live: "Reading A.tsx", logged: "" }], 0);
    s.update([], 1000);
    expect(s.update([{ run, live: "", logged: "Working…" }], 2000).get(run)).toBe("Working…");
  });

  it("holds each run's words on its own", () => {
    const s = new SteadySteps();
    const words = s.update(
      [
        { run: "a", live: "Reading A.tsx", logged: "" },
        { run: "b", live: "", logged: "Working…" },
      ],
      0,
    );
    expect([...words]).toEqual([
      ["a", "Reading A.tsx"],
      ["b", "Working…"],
    ]);
  });
});
