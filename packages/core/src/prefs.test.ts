import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Prefs } from "./contracts.ts";
import { readPrefs, writePrefs } from "./prefs.ts";

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const f of cleanups.splice(0)) f();
});

function dir(): string {
  const d = realpathSync(mkdtempSync(path.join(tmpdir(), "onsite-prefs-")));
  cleanups.push(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

const saved = (d: string) => JSON.parse(readFileSync(path.join(d, "prefs.json"), "utf8")) as unknown;
/** A partial save, as the overlay sends it. */
const part = (p: Record<string, unknown>) => p as unknown as Prefs;

describe("prefs", () => {
  it("gives the default without a file, and for a file that does not parse", async () => {
    const d = dir();
    expect(await readPrefs(d)).toEqual({ scheme: "auto" });
    writeFileSync(path.join(d, "prefs.json"), "{not json");
    expect(await readPrefs(d)).toEqual({ scheme: "auto" });
  });

  it("saves every field and reads it back", async () => {
    const d = dir();
    const all: Prefs = {
      scheme: "dark",
      hidden: true,
      model: "claude-sonnet-5-5",
      takes: 3,
      skills: { "project:design": false, "user:frontend-design": true },
    };
    expect(await writePrefs(d, all)).toEqual(all);
    expect(await readPrefs(d)).toEqual(all);
    expect(saved(d)).toEqual(all);
  });

  it("gives a bad field its default on read, and keeps the others", async () => {
    const d = dir();
    writeFileSync(
      path.join(d, "prefs.json"),
      JSON.stringify({
        scheme: "blue",
        hidden: "yes",
        model: "bad model name!",
        takes: 7,
        skills: { "project:ok": true, "nope:x": true, "user:bad": "on" },
        extra: 1,
      }),
    );
    expect(await readPrefs(d)).toEqual({ scheme: "auto", skills: { "project:ok": true } });
    writeFileSync(path.join(d, "prefs.json"), JSON.stringify({ scheme: "light", takes: 2.5, skills: [] }));
    expect(await readPrefs(d)).toEqual({ scheme: "light" });
  });

  it("merges a save into the saved prefs, so a partial save keeps scheme", async () => {
    const d = dir();
    await writePrefs(d, { scheme: "dark", takes: 2 });
    expect(await writePrefs(d, part({ model: "claude-opus-5-5" }))).toEqual({
      scheme: "dark",
      takes: 2,
      model: "claude-opus-5-5",
    });
    expect(await writePrefs(d, part({ hidden: true }))).toEqual({
      scheme: "dark",
      takes: 2,
      model: "claude-opus-5-5",
      hidden: true,
    });
    expect(await writePrefs(d, part({}))).toEqual(await readPrefs(d));
  });

  it("gives a field its default again with null, and the model with an empty name", async () => {
    const d = dir();
    await writePrefs(d, { scheme: "light", hidden: true, model: "claude-x", takes: 3 });
    expect(await writePrefs(d, part({ hidden: null, takes: null, model: "  " }))).toEqual({ scheme: "light" });
    await expect(writePrefs(d, part({ scheme: null }))).rejects.toMatchObject({ code: "bad_request" });
  });

  it("merges skill toggles per skill, and null gives one its default", async () => {
    const d = dir();
    await writePrefs(d, part({ skills: { "project:a": false } }));
    expect(await writePrefs(d, part({ skills: { "user:b": true } }))).toEqual({
      scheme: "auto",
      skills: { "project:a": false, "user:b": true },
    });
    expect(await writePrefs(d, part({ skills: { "project:a": null } }))).toEqual({
      scheme: "auto",
      skills: { "user:b": true },
    });
    expect(await writePrefs(d, part({ skills: { "user:b": null } }))).toEqual({ scheme: "auto" });
  });

  it("drops a toggle of a skill that does not exist, when the caller names the skills", async () => {
    const d = dir();
    await writePrefs(d, part({ skills: { "project:gone": true, "project:here": false } }));
    const out = await writePrefs(d, part({ skills: { "user:new": true } }), {
      skills: new Set(["project:here", "user:new"]),
    });
    expect(out.skills).toEqual({ "project:here": false, "user:new": true });
  });

  it("refuses a bad value of each field, and changes nothing", async () => {
    const d = dir();
    await writePrefs(d, { scheme: "dark", takes: 2 });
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
    ];
    for (const b of bad) {
      await expect(writePrefs(d, part(b)), JSON.stringify(b)).rejects.toMatchObject({ code: "bad_request" });
    }
    await expect(writePrefs(d, null as never)).rejects.toMatchObject({ code: "bad_request" });
    expect(await readPrefs(d)).toEqual({ scheme: "dark", takes: 2 });
  });
});
