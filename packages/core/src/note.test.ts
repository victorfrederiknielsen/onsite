import { describe, expect, it } from "vitest";
import { NOTE_POINT_MAX, NOTE_TITLE_MAX, NOTE_WHY_MAX } from "./contracts.ts";
import { cardText, cleanCard } from "./note.ts";

const WHY = "Studios compare price before they read a pitch, so the plans come first.";
const POINTS = ["**Three plan cards** near the top", "A short line under each card on who it suits"];
const card = (over: Record<string, unknown> = {}) =>
  cleanCard({ title: "Plan cards first", why: WHY, points: POINTS, ...over });

describe("cleanCard", () => {
  it("keeps a good card as it is", () => {
    expect(card()).toEqual({ title: "Plan cards first", why: WHY, points: POINTS });
  });

  it("collapses white space, drops backticks and control characters, and shortens each path", () => {
    expect(
      card({
        title: "  A `Hero`\n title ",
        why: "The title in src/components/Hero.tsx\u0007 reads first, and works in light/dark.",
        points: ["- **Bold** lead in ./Card.tsx", "2. A line under it"],
      }),
    ).toEqual({
      title: "A Hero title",
      why: "The title in Hero.tsx reads first, and works in light/dark.",
      points: ["**Bold** lead in Card.tsx", "A line under it"],
    });
  });

  it("keeps bold in the points only", () => {
    const c = card({ title: "**Plan** cards", why: `**Why**: ${WHY}` });
    expect(c.title).toBe("Plan cards");
    expect(c.why).toBe(`Why: ${WHY}`);
    expect(c.points[0]).toBe("**Three plan cards** near the top");
  });

  it("refuses a code block in any field, with a plain reason", () => {
    expect(() => card({ title: "```tsx\n<Bar />\n```" })).toThrow("title holds a code block");
    expect(() => card({ points: ["A bar", "~~~\nx\n~~~"] })).toThrow("point 2 holds a code block");
  });

  it("refuses a field out of its limits after the clean", () => {
    expect(() => card({ title: "x".repeat(NOTE_TITLE_MAX + 1) })).toThrow(
      `title is ${NOTE_TITLE_MAX + 1} characters; write 3 to ${NOTE_TITLE_MAX}.`,
    );
    expect(() => card({ why: "Short." })).toThrow(`why is 6 characters; write 20 to ${NOTE_WHY_MAX}.`);
    expect(() => card({ points: ["A bar", "x".repeat(NOTE_POINT_MAX + 1)] })).toThrow(
      `point 2 is ${NOTE_POINT_MAX + 1} characters`,
    );
    expect(() => card({ points: ["One point"] })).toThrow("points has 1 items; write 2 to 4");
    expect(() => card({ points: ["a1", "b2", "c3", "d4", "e5"] })).toThrow("points has 5 items");
    // Long paths count after they are shortened.
    expect(card({ title: `${"src/a/very/long/".repeat(6)}Hero.tsx` }).title).toBe("Hero.tsx");
  });

  it("refuses a field that is not a string, and points that are not a list", () => {
    expect(() => card({ title: 3 })).toThrow("title must be a string.");
    expect(() => card({ points: "a, b" })).toThrow("points must be a list of strings.");
    expect(() => card({ points: ["A bar", 2] })).toThrow("point 2 must be a string.");
  });
});

describe("cardText", () => {
  it("is the card as plain lines, with no bold marks", () => {
    expect(cardText(card())).toBe(
      `Plan cards first\n${WHY}\n- Three plan cards near the top\n- A short line under each card on who it suits`,
    );
  });
});
