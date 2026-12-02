import { describe, expect, it } from "vitest";
import { css, EASE, MOTION, reducedCss } from "./styles.ts";

/** The rules, without the keyframes, as [selectors, body]. */
function rules(text: string): Array<[string, string]> {
  const top = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Array<[string, string]> = [];
  for (const m of top.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*\s*\}/g, "").matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    out.push([m[1]!.trim(), m[2]!]);
  }
  return out;
}

const reduced = reducedCss;

describe("motion", () => {
  it("uses the times of the motion spec and one curve", () => {
    expect(MOTION).toMatchObject({ panel: 180, step: 140, flash: 720, swap: 160, alt: 90 });
    expect(EASE).toBe("cubic-bezier(.2,.8,.2,1)");
    for (const [sel, body] of rules(css)) {
      const anim = /animation:\s*([^;]+)/.exec(body)?.[1];
      // Every eased animation uses the one curve; the spinner turns linearly and the caret blinks in steps.
      if (anim && !anim.includes("linear") && !anim.includes("steps")) expect(anim, sel).toContain(EASE);
    }
  });

  it("has a still fallback for every motion under reduced motion", () => {
    const moving = rules(css).filter(([, body]) => /animation:|transition:/.test(body));
    expect(moving.length).toBeGreaterThan(10);
    for (const [sel] of moving) {
      const parts = sel.split(",").map((s) => s.trim());
      // The base rule's selector (without :hover and the like) must be named in the reduced block.
      for (const p of parts) expect(reduced, `${p} has no still fallback`).toContain(p.replace(/:(hover|active)$/, ""));
    }
    expect(reduced).toMatch(/\.flash \{ animation: os-still 900ms steps\(1\)/);
    expect(reduced).toMatch(/\.spin \{ animation-duration: 2s; \}/);
  });

  it("keeps the logo's dot pulse under reduced motion, as a ring that fades and does not grow (T-039)", () => {
    expect(css).not.toContain("prefers-reduced-motion");
    expect(reduced).not.toMatch(/\.dotpulse[^{]*\{[^}]*display: none/);
    expect(reduced).toMatch(/\.dotpulse \{ animation: os-dotfade 2s /);
    const fade = /@keyframes os-dotfade \{([^\n]*)\n/.exec(css)?.[1] ?? "";
    expect(fade.match(/scale\(([\d.]+)\)/g)).toEqual(["scale(1.7)", "scale(1.7)"]);
  });
});

describe("scroll areas", () => {
  it("keep the wheel: at their end, the page behind them does not scroll (T-034)", () => {
    const rule = rules(css).find(([, body]) => /overscroll-behavior:\s*contain/.test(body));
    const sels = rule?.[0].split(",").map((s) => s.trim()) ?? [];
    // The thread, the card's body, the Export prompt and the diffs.
    expect(sels).toEqual(expect.arrayContaining([".body", ".tcard .tcb", ".prompt", ".diff"]));
  });
});
