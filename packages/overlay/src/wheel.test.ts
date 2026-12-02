// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { fitWheel, SCROLL_AREAS, watchWheel } from "./wheel.ts";

/** An element with a given scroll size and inner size: happy-dom has no layout. */
function area(cls: string, size: { sw: number; sh: number; cw: number; ch: number }): HTMLElement {
  const el = document.createElement("div");
  el.className = cls;
  for (const [k, v] of Object.entries({
    scrollWidth: size.sw,
    scrollHeight: size.sh,
    clientWidth: size.cw,
    clientHeight: size.ch,
  }))
    Object.defineProperty(el, k, { configurable: true, get: () => v });
  return el;
}

describe("the wheel over the overlay's scroll areas (T-040)", () => {
  afterEach(() => document.body.replaceChildren());

  it("lets the wheel through on each axis where an area has nothing to scroll", () => {
    const short = area("body", { sw: 300, sh: 100, cw: 300, ch: 200 });
    fitWheel(short);
    expect(short.style.overscrollBehaviorY).toBe("auto");
    expect(short.style.overscrollBehaviorX).toBe("auto");
    const long = area("body", { sw: 300, sh: 900, cw: 300, ch: 200 });
    fitWheel(long);
    // The stylesheet's `contain` holds on the axis that scrolls.
    expect(long.style.overscrollBehaviorY).toBe("");
    expect(long.style.overscrollBehaviorX).toBe("auto");
  });

  it("checks the areas under the pointer as it comes over them, and on a wheel tick", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    let sh = 100;
    const thread = area("body", { sw: 300, sh: 0, cw: 300, ch: 200 });
    Object.defineProperty(thread, "scrollHeight", { configurable: true, get: () => sh });
    const line = document.createElement("p");
    thread.append(line);
    root.append(thread);
    const stop = watchWheel(root);
    line.dispatchEvent(new Event("pointerover", { bubbles: true, composed: true }));
    expect(thread.style.overscrollBehaviorY).toBe("auto");
    // The thread grew under a pointer at rest: the next tick keeps the wheel.
    sh = 900;
    line.dispatchEvent(new Event("wheel", { bubbles: true, composed: true }));
    expect(thread.style.overscrollBehaviorY).toBe("");
    stop();
    sh = 100;
    line.dispatchEvent(new Event("wheel", { bubbles: true, composed: true }));
    expect(thread.style.overscrollBehaviorY).toBe("");
  });

  it("names the thread, the card's body, the Export prompt, the diffs and the composer's text", () => {
    expect(SCROLL_AREAS.split(",").map((s) => s.trim())).toEqual(
      expect.arrayContaining([".body", ".tcard .tcb", ".prompt", ".diff", ".pill textarea"]),
    );
  });
});
