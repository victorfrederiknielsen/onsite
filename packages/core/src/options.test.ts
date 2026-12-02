import { describe, expect, it } from "vitest";
import type { TakeOption } from "./contracts.ts";
import { checkValue, cleanOptions, stripMarks, valueText, writeOption } from "./options.ts";

const CSS = `.hero {\n  animation: rise 320ms /* onsite:speed */ ease both;\n  border-radius: 12px /* onsite:rad */;\n}\n`;
const TS = `export const enter = "rise" /* onsite:enter */;\nexport const style = { opacity: '0.5' /* onsite:fade */ };\n`;
const FILES = [
  { path: "src/hero.css", content: CSS },
  { path: "src/Hero.tsx", content: TS },
];

const speed = { id: "speed", label: "Speed", kind: "range", min: 120, max: 600, step: 20, unit: "ms", default: 320 };
const enter = {
  id: "enter",
  label: "Hero entrance",
  kind: "choice",
  values: [
    { value: "fade", label: "Fade" },
    { value: "rise", label: "Rise" },
    { value: "none", label: "None" },
  ],
  default: "rise",
};

describe("cleanOptions", () => {
  it("finds each option's marker in the take's files, after its default", () => {
    expect(cleanOptions([speed, enter], FILES)).toEqual([
      { ...speed, path: "src/hero.css" },
      { ...enter, path: "src/Hero.tsx" },
    ]);
    // No options is fine: most takes have none.
    expect(cleanOptions(undefined, FILES)).toEqual([]);
    expect(cleanOptions([], FILES)).toEqual([]);
  });

  it("takes a choice's values as plain strings, with the value as its label", () => {
    const o = cleanOptions([{ ...enter, values: ["fade", "rise"] }], FILES)[0]!;
    expect(o.kind === "choice" && o.values).toEqual([
      { value: "fade", label: "fade" },
      { value: "rise", label: "rise" },
    ]);
  });

  it("refuses an option whose marker is missing, doubled or not after its default", () => {
    expect(() => cleanOptions([{ ...speed, id: "pace" }], FILES)).toThrow(
      "option pace: no file of the take holds its marker. Write /* onsite:pace */ right after the value",
    );
    const twice = [{ path: "a.css", content: `${CSS}${CSS}` }];
    expect(() => cleanOptions([speed], twice)).toThrow("option speed: its marker is in 2 places");
    expect(() => cleanOptions([{ ...speed, default: 400 }], FILES)).toThrow(
      "option speed: the value before its marker is 320, but its default is 400.",
    );
    expect(() => cleanOptions([{ ...enter, default: "fade" }], FILES)).toThrow("its default is fade");
    const loose = [{ path: "a.css", content: "a { color: red; } /* onsite:speed */" }];
    expect(() => cleanOptions([speed], loose)).toThrow("option speed: no number before its marker");
    const unit = [{ path: "a.css", content: "a { gap: 2rem /* onsite:speed */; }" }];
    expect(() => cleanOptions([speed], unit)).toThrow("has the unit rem, not ms");
  });

  it("refuses a bad shape with a plain reason", () => {
    expect(() => cleanOptions("speed", FILES)).toThrow("options must be a list.");
    expect(() => cleanOptions([speed, enter, speed, enter, speed], FILES)).toThrow("at most 4 options; you gave 5");
    expect(() => cleanOptions([{ ...speed, id: "Speed!" }], FILES)).toThrow("id must be lower case letters");
    expect(() => cleanOptions([speed, speed], FILES)).toThrow("Two options have the id speed.");
    expect(() => cleanOptions([{ ...speed, kind: "knob" }], FILES)).toThrow("kind must be choice or range");
    expect(() => cleanOptions([{ ...speed, min: 600, max: 120 }], FILES)).toThrow("min must be less than max");
    expect(() => cleanOptions([{ ...speed, step: 0 }], FILES)).toThrow("step must be more than 0");
    expect(() => cleanOptions([{ ...speed, unit: "m/s" }], FILES)).toThrow("unit must be");
    expect(() => cleanOptions([{ ...speed, default: 700 }], FILES)).toThrow("default must be a number from 120 to 600");
    expect(() => cleanOptions([{ ...enter, values: ["rise"] }], FILES)).toThrow("a choice needs 2 to 4 values");
    expect(() => cleanOptions([{ ...enter, values: ["rise", 'fa"de'] }], FILES)).toThrow("no quote");
    expect(() => cleanOptions([{ ...enter, values: ["rise", "rise"] }], FILES)).toThrow("two values are the same");
    expect(() => cleanOptions([{ ...enter, label: "" }], FILES)).toThrow("label is 0 characters");
  });
});

const [SPEED, ENTER] = cleanOptions([speed, enter], FILES) as [TakeOption, TakeOption];
const FADE = cleanOptions(
  [{ id: "fade", label: "Fade", kind: "range", min: 0, max: 1, step: 0.1, unit: "", default: 0.5 }],
  FILES,
)[0]!;
const RAD = cleanOptions(
  [{ id: "rad", label: "Corners", kind: "range", min: 4, max: 20, step: 1, unit: "px", default: 12 }],
  FILES,
)[0]!;

describe("writeOption", () => {
  it("rewrites a range's number and keeps its unit", () => {
    expect(writeOption(CSS, SPEED, 480)).toBe(CSS.replace("320ms /*", "480ms /*"));
    expect(writeOption(CSS, RAD, 20)).toBe(CSS.replace("12px /*", "20px /*"));
  });

  it("rewrites a choice inside its quotes, and a bare one", () => {
    expect(writeOption(TS, ENTER, "fade")).toBe(TS.replace('"rise" /*', '"fade" /*'));
    const bare = `.a { animation-name: rise /* onsite:enter */; }`;
    expect(writeOption(bare, ENTER, "none")).toBe(".a { animation-name: none /* onsite:enter */; }");
  });

  it("keeps a number's quotes, and writes it with no float noise", () => {
    expect(writeOption(TS, FADE, checkValue(FADE, 0.30000000000000004))).toBe(TS.replace("'0.5' /*", "'0.3' /*"));
  });

  it("refuses when the marker is gone or the value before it does not fit", () => {
    expect(() => writeOption("a { }", SPEED, 400)).toThrow("The marker of Speed is no longer in src/hero.css.");
    expect(() => writeOption('const e = "jump" /* onsite:enter */;', ENTER, "fade")).toThrow(
      "the text before its marker is not one of its values",
    );
  });
});

describe("checkValue", () => {
  it("takes a choice's value, and a range's number on its grid", () => {
    expect(checkValue(ENTER, "fade")).toBe("fade");
    expect(checkValue(SPEED, 333)).toBe(340);
    expect(checkValue(SPEED, 600)).toBe(600);
    expect(() => checkValue(ENTER, "jump")).toThrow("value must be one of fade, rise, none.");
    expect(() => checkValue(SPEED, 700)).toThrow("value must be a number from 120 to 600.");
    expect(() => checkValue(SPEED, "400")).toThrow("value must be a number");
  });
});

describe("stripMarks and valueText", () => {
  it("removes every marker and the space before it, and nothing else", () => {
    expect(stripMarks(CSS)).toBe(`.hero {\n  animation: rise 320ms ease both;\n  border-radius: 12px;\n}\n`);
    expect(stripMarks(TS)).toBe(`export const enter = "rise";\nexport const style = { opacity: '0.5' };\n`);
    expect(stripMarks("/* a comment */ x")).toBe("/* a comment */ x");
  });

  it("shows a choice by its label and a range with its unit", () => {
    expect(valueText(ENTER, "rise")).toBe("Rise");
    expect(valueText(SPEED, 320)).toBe("320 ms");
    expect(valueText(FADE, 0.5)).toBe("0.5");
    expect(valueText({ ...RAD, unit: "%" } as TakeOption, 40)).toBe("40%");
  });
});
