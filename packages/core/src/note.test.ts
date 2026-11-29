import { describe, expect, it } from "vitest";
import { NOTE_MAX, NOTE_MIN } from "./contracts.ts";
import { cleanNote } from "./note.ts";

const tail = " It keeps the card calm and puts the number first.";

describe("cleanNote", () => {
  it("collapses white space and drops backticks", () => {
    expect(cleanNote(`  A ${"`"}ProjectCard${"`"} with a bar\n\n that fills   as the budget is used.\t${tail} `)).toBe(
      `A ProjectCard with a bar that fills as the budget is used.${tail}`,
    );
  });

  it("shortens each path to its last part, and keeps the punctuation around it", () => {
    expect(cleanNote(`The bar lives in src/components/ProjectCard.tsx, styled in (src/styles.css).${tail}`)).toBe(
      `The bar lives in ProjectCard.tsx, styled in (styles.css).${tail}`,
    );
    expect(cleanNote(`See C:\\work\\app\\src\\Budget.tsx and /Users/me/app/src/App.tsx for it.${tail}`)).toBe(
      `See Budget.tsx and App.tsx for it.${tail}`,
    );
    expect(cleanNote(`One file: ./Card.tsx, and a folder: src/components/cards/.${tail}`)).toBe(
      `One file: Card.tsx, and a folder: cards.${tail}`,
    );
  });

  it("keeps words with one slash that are not paths", () => {
    expect(cleanNote(`It works in light/dark and on and/or off screens.${tail}`)).toBe(
      `It works in light/dark and on and/or off screens.${tail}`,
    );
  });

  it("refuses a code block with a plain reason", () => {
    expect(() => cleanNote(`A bar.\n\`\`\`tsx\n<Bar />\n\`\`\`\n${tail}`)).toThrow(/code block/);
    expect(() => cleanNote(`A bar.\n~~~\n<Bar />\n~~~\n${tail}`)).toThrow(/plain words/);
  });

  it(`refuses a note shorter than ${NOTE_MIN} or longer than ${NOTE_MAX} characters after the clean`, () => {
    expect(() => cleanNote("A bar.")).toThrow("The note is 6 characters; write 60 to 320.");
    expect(() => cleanNote("x".repeat(NOTE_MAX + 1))).toThrow(`The note is ${NOTE_MAX + 1} characters`);
    expect(cleanNote("x".repeat(NOTE_MIN))).toHaveLength(NOTE_MIN);
    expect(cleanNote("x".repeat(NOTE_MAX))).toHaveLength(NOTE_MAX);
    // Long paths count after they are shortened.
    const long = `${"src/a/very/long/folder/path/".repeat(12)}Card.tsx holds the new card.${tail}`;
    expect(long.length).toBeGreaterThan(NOTE_MAX);
    expect(cleanNote(long)).toBe(`Card.tsx holds the new card.${tail}`);
    // White space alone is short.
    expect(() => cleanNote(" \n ".repeat(40))).toThrow("The note is 0 characters");
  });

  it("refuses text that is not a string, and drops control characters", () => {
    expect(() => cleanNote(3)).toThrow("text must be a string.");
    expect(cleanNote(`A bar\u0007 that fills as the budget is used.${tail}`)).toBe(
      `A bar that fills as the budget is used.${tail}`,
    );
  });
});
