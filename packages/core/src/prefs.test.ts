import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DESIGN_BASES, type Prefs, VIEWPORT_MAX, VIEWPORT_MIN, VIEWPORT_PRESETS } from "./contracts.ts";
import {
  DOCK_ANCHORS,
  dockAnchor,
  FRAME_LABELS,
  FRAME_MOTIONS,
  FRAME_OUTLINES,
  MOTION_PREFS,
  readPrefs,
  SHOW_CHANGES,
  WORKING_LOGOS,
  writePrefs,
} from "./prefs.ts";

let dir = "";
const file = () => path.join(dir, "prefs.json");
const saved = () => JSON.parse(readFileSync(file(), "utf8")) as unknown;
/** A partial save, as the overlay sends it. */
const part = (p: Record<string, unknown>) => p as unknown as Prefs;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "onsite-prefs-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("prefs: the dock", () => {
  it("knows the six dock anchors, and falls back to bottom-right for anything else", () => {
    expect(DOCK_ANCHORS).toHaveLength(6);
    for (const a of DOCK_ANCHORS) expect(dockAnchor(a)).toBe(a);
    for (const v of ["middle", "", 3, null, undefined, {}]) expect(dockAnchor(v)).toBe("bottom-right");
  });

  it("saves the dock with the scheme, and reads it back", async () => {
    expect(await writePrefs(dir, { scheme: "dark", dock: "top-left" })).toEqual({ scheme: "dark", dock: "top-left" });
    expect(await readPrefs(dir)).toEqual({ scheme: "dark", dock: "top-left" });
    expect(saved()).toEqual({ scheme: "dark", dock: "top-left" });
  });

  it("saves an unknown dock as bottom-right", async () => {
    expect(await writePrefs(dir, { scheme: "auto", dock: "middle" as never })).toEqual({
      scheme: "auto",
      dock: "bottom-right",
    });
  });

  it("keeps the saved dock when a request sets only the scheme", async () => {
    await writePrefs(dir, { scheme: "auto", dock: "bottom-center" });
    expect(await writePrefs(dir, { scheme: "light" })).toEqual({ scheme: "light", dock: "bottom-center" });
  });

  it("reads a file without a dock as before, and an unknown dock in the file as bottom-right", async () => {
    writeFileSync(file(), JSON.stringify({ scheme: "dark" }));
    expect(await readPrefs(dir)).toEqual({ scheme: "dark" });
    writeFileSync(file(), JSON.stringify({ scheme: "dark", dock: "nowhere" }));
    expect(await readPrefs(dir)).toEqual({ scheme: "dark", dock: "bottom-right" });
  });

  it("still refuses a bad scheme", async () => {
    await expect(writePrefs(dir, { scheme: "blue" as never, dock: "top-left" })).rejects.toMatchObject({
      code: "bad_request",
    });
  });
});

describe("prefs: the settings menu", () => {
  it("gives the default without a file, and for a file that does not parse", async () => {
    expect(await readPrefs(dir)).toEqual({ scheme: "auto" });
    writeFileSync(file(), "{not json");
    expect(await readPrefs(dir)).toEqual({ scheme: "auto" });
  });

  it("saves every field and reads it back", async () => {
    const all: Prefs = {
      scheme: "dark",
      dock: "top-center",
      hidden: true,
      model: "claude-sonnet-5-5",
      takes: 3,
      skills: { "project:design": false, "user:frontend-design": true },
      designBase: "radix",
      working: "relay",
      motion: "reduce",
      frameMotion: "off",
      frameOutline: "line",
      frameLabels: "always",
    };
    expect(await writePrefs(dir, all)).toEqual(all);
    expect(await readPrefs(dir)).toEqual(all);
    expect(saved()).toEqual(all);
  });

  it("gives a bad field its default on read, and keeps the others", async () => {
    writeFileSync(
      file(),
      JSON.stringify({
        scheme: "blue",
        hidden: "yes",
        model: "bad model name!",
        takes: 7,
        skills: { "project:ok": true, "nope:x": true, "user:bad": "on" },
        extra: 1,
      }),
    );
    expect(await readPrefs(dir)).toEqual({ scheme: "auto", skills: { "project:ok": true } });
    writeFileSync(file(), JSON.stringify({ scheme: "light", takes: 2.5, skills: [] }));
    expect(await readPrefs(dir)).toEqual({ scheme: "light" });
  });

  it("merges a save into the saved prefs, so a partial save keeps scheme and dock", async () => {
    await writePrefs(dir, { scheme: "dark", dock: "top-left", takes: 2 });
    expect(await writePrefs(dir, part({ model: "claude-opus-5-5" }))).toEqual({
      scheme: "dark",
      dock: "top-left",
      takes: 2,
      model: "claude-opus-5-5",
    });
    expect(await writePrefs(dir, part({ hidden: true }))).toEqual({
      scheme: "dark",
      dock: "top-left",
      takes: 2,
      model: "claude-opus-5-5",
      hidden: true,
    });
    expect(await writePrefs(dir, part({}))).toEqual(await readPrefs(dir));
  });

  it("gives a field its default again with null, and the model with an empty name", async () => {
    await writePrefs(dir, { scheme: "light", dock: "top-right", hidden: true, model: "claude-x", takes: 3 });
    expect(await writePrefs(dir, part({ dock: null, hidden: null, takes: null, model: "  " }))).toEqual({
      scheme: "light",
    });
    await expect(writePrefs(dir, part({ scheme: null }))).rejects.toMatchObject({ code: "bad_request" });
  });

  it("saves a design base, keeps it across a partial save, and goes back to Off with null", async () => {
    for (const b of DESIGN_BASES) {
      expect(await writePrefs(dir, part({ designBase: b }))).toEqual({ scheme: "auto", designBase: b });
      expect(await readPrefs(dir)).toEqual({ scheme: "auto", designBase: b });
    }
    expect(await writePrefs(dir, part({ takes: 2 }))).toEqual({ scheme: "auto", takes: 2, designBase: "material" });
    expect(await writePrefs(dir, part({ designBase: null }))).toEqual({ scheme: "auto", takes: 2 });
    expect(saved()).toEqual({ scheme: "auto", takes: 2 });
    // An unknown base in the file reads as Off; the other fields stay.
    writeFileSync(file(), JSON.stringify({ scheme: "dark", designBase: "bootstrap" }));
    expect(await readPrefs(dir)).toEqual({ scheme: "dark" });
  });

  it("saves the working animation and the motion, keeps them across a partial save, and null gives the default", async () => {
    for (const w of WORKING_LOGOS) {
      expect(await writePrefs(dir, part({ working: w }))).toEqual({ scheme: "auto", working: w });
    }
    for (const m of MOTION_PREFS) {
      expect(await writePrefs(dir, part({ motion: m }))).toEqual({ scheme: "auto", working: "pulse", motion: m });
    }
    expect(await writePrefs(dir, part({ scheme: "dark", dock: "top-left" }))).toEqual({
      scheme: "dark",
      dock: "top-left",
      working: "pulse",
      motion: "reduce",
    });
    expect(await readPrefs(dir)).toEqual({ scheme: "dark", dock: "top-left", working: "pulse", motion: "reduce" });
    expect(await writePrefs(dir, part({ working: null, motion: null }))).toEqual({ scheme: "dark", dock: "top-left" });
    // An unknown value in the file reads as the default; the other fields stay.
    writeFileSync(file(), JSON.stringify({ scheme: "light", working: "snake", motion: "slow" }));
    expect(await readPrefs(dir)).toEqual({ scheme: "light" });
  });

  it("saves the frame settings, keeps them across a partial save, refuses an unknown one, and null gives the default", async () => {
    for (const v of FRAME_MOTIONS) {
      expect(await writePrefs(dir, part({ frameMotion: v }))).toEqual({ scheme: "auto", frameMotion: v });
    }
    for (const v of FRAME_OUTLINES) {
      expect((await writePrefs(dir, part({ frameOutline: v }))).frameOutline).toBe(v);
    }
    for (const v of FRAME_LABELS) {
      expect((await writePrefs(dir, part({ frameLabels: v }))).frameLabels).toBe(v);
    }
    expect(await readPrefs(dir)).toEqual({
      scheme: "auto",
      frameMotion: "off",
      frameOutline: "none",
      frameLabels: "off",
    });
    await expect(writePrefs(dir, part({ frameOutline: "dotted" }))).rejects.toThrow(/frameOutline must be one of/);
    expect(await writePrefs(dir, part({ frameMotion: null, frameOutline: null, frameLabels: null }))).toEqual({
      scheme: "auto",
    });
    // An unknown value in the file reads as the default; the other fields stay.
    writeFileSync(
      file(),
      JSON.stringify({ scheme: "light", frameMotion: "spin", frameOutline: 3, frameLabels: "always" }),
    );
    expect(await readPrefs(dir)).toEqual({ scheme: "light", frameLabels: "always" });
  });

  it("saves Show changes, refuses an unknown one, and null gives live", async () => {
    for (const v of SHOW_CHANGES) {
      expect(await writePrefs(dir, part({ showChanges: v }))).toEqual({ scheme: "auto", showChanges: v });
    }
    await expect(writePrefs(dir, part({ showChanges: "later" }))).rejects.toThrow(/showChanges must be one of/);
    expect(await writePrefs(dir, part({ showChanges: null }))).toEqual({ scheme: "auto" });
  });

  it("saves the side-by-side size as a preset or a custom size, and null gives Fit", async () => {
    for (const preset of VIEWPORT_PRESETS) {
      expect(await writePrefs(dir, part({ viewport: { preset } }))).toEqual({ scheme: "auto", viewport: { preset } });
    }
    // A preset drops a size sent with it: the preset names the size.
    expect(await writePrefs(dir, part({ viewport: { preset: "phone", w: 500, h: 500 } }))).toEqual({
      scheme: "auto",
      viewport: { preset: "phone" },
    });
    expect(await writePrefs(dir, part({ viewport: { w: 860, h: 780 }, scheme: "dark" }))).toEqual({
      scheme: "dark",
      viewport: { w: 860, h: 780 },
    });
    expect(await readPrefs(dir)).toEqual({ scheme: "dark", viewport: { w: 860, h: 780 } });
    expect(await writePrefs(dir, part({ viewport: null }))).toEqual({ scheme: "dark" });
    // A bad size in the file reads as the default; the other fields stay.
    writeFileSync(file(), JSON.stringify({ scheme: "light", viewport: { w: 10, h: 780 } }));
    expect(await readPrefs(dir)).toEqual({ scheme: "light" });
  });

  it("merges skill toggles per skill, and null gives one its default", async () => {
    await writePrefs(dir, part({ skills: { "project:a": false } }));
    expect(await writePrefs(dir, part({ skills: { "user:b": true } }))).toEqual({
      scheme: "auto",
      skills: { "project:a": false, "user:b": true },
    });
    expect(await writePrefs(dir, part({ skills: { "project:a": null } }))).toEqual({
      scheme: "auto",
      skills: { "user:b": true },
    });
    expect(await writePrefs(dir, part({ skills: { "user:b": null } }))).toEqual({ scheme: "auto" });
  });

  it("drops a toggle of a skill that does not exist, when the caller names the skills", async () => {
    await writePrefs(dir, part({ skills: { "project:gone": true, "project:here": false } }));
    const out = await writePrefs(dir, part({ skills: { "user:new": true } }), {
      skills: new Set(["project:here", "user:new"]),
    });
    expect(out.skills).toEqual({ "project:here": false, "user:new": true });
  });

  it("refuses a bad value of each field, and changes nothing", async () => {
    await writePrefs(dir, { scheme: "dark", takes: 2 });
    const bad: Array<Record<string, unknown>> = [
      { scheme: "blue" },
      { hidden: "yes" },
      { model: 5 },
      { model: "has spaces in it" },
      { model: "x".repeat(101) },
      { takes: 0 },
      { takes: 4 },
      { takes: 1.5 },
      { skills: ["project:a"] },
      { skills: { "other:a": true } },
      { skills: { "project:a": "on" } },
      { designBase: "bootstrap" },
      { designBase: true },
      { working: "snake" },
      { working: 1 },
      { motion: "none" },
      { motion: false },
      { viewport: "laptop" },
      { viewport: { preset: "watch" } },
      { viewport: { w: 860 } },
      { viewport: { w: VIEWPORT_MIN - 1, h: 780 } },
      { viewport: { w: 860, h: VIEWPORT_MAX + 1 } },
      { viewport: { w: 860.5, h: 780 } },
    ];
    for (const b of bad) {
      await expect(writePrefs(dir, part(b)), JSON.stringify(b)).rejects.toMatchObject({ code: "bad_request" });
    }
    await expect(writePrefs(dir, null as never)).rejects.toMatchObject({ code: "bad_request" });
    expect(await readPrefs(dir)).toEqual({ scheme: "dark", takes: 2 });
  });
});
