import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { io } from "./atomic.ts";
import { TMP_MARK } from "./contracts.ts";
import { BUILTIN_PRESETS, deletePreset, listPresets, MAX_PRESETS, readPresets, savePreset } from "./presets.ts";

const cleanups: Array<() => void> = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const f of cleanups.splice(0)) f();
});

/** A temp .onsite folder. It does not exist yet, as before the first save. */
function dir(): string {
  const top = realpathSync(mkdtempSync(path.join(tmpdir(), "onsite-presets-")));
  cleanups.push(() => rmSync(top, { recursive: true, force: true }));
  return path.join(top, ".onsite");
}

const file = (d: string) => path.join(d, "presets.json");

describe("presets", () => {
  it("ships the six built-in presets, read-only", async () => {
    expect(BUILTIN_PRESETS.map((p) => p.name)).toEqual([
      "Tighten spacing",
      "Clearer hierarchy",
      "Add realistic sample data",
      "Simplify",
      "Make it responsive",
      "Polish states (hover, focus, empty, loading)",
    ]);
    for (const p of BUILTIN_PRESETS) {
      expect(p.source).toBe("builtin");
      expect(p.id).toMatch(/^builtin:[a-z-]+$/);
      expect(p.message.length).toBeGreaterThan(40);
    }
    expect(BUILTIN_PRESETS.find((p) => p.name === "Add realistic sample data")?.message).toContain("sample");
    expect(await listPresets(dir())).toEqual(BUILTIN_PRESETS);
  });

  it("makes, lists and updates a project preset in .onsite/presets.json", async () => {
    const d = dir();
    const made = await savePreset(d, { name: "  Match the   table ", message: " Like the invoices table. ", count: 2 });
    expect(made).toEqual({
      id: expect.stringMatching(/^p[0-9a-f]{8}$/),
      name: "Match the table",
      message: "Like the invoices table.",
      count: 2,
      source: "project",
    });
    const other = await savePreset(d, { name: "Second", message: "Two." });
    expect(other.count).toBeUndefined();
    expect((await listPresets(d)).map((p) => p.name)).toEqual([
      ...BUILTIN_PRESETS.map((p) => p.name),
      "Match the table",
      "Second",
    ]);

    const updated = await savePreset(d, { id: made.id, name: "Match the table", message: "Changed." });
    expect(updated).toEqual({ id: made.id, name: "Match the table", message: "Changed.", source: "project" });
    expect(JSON.parse(readFileSync(file(d), "utf8"))).toEqual({
      presets: [
        { id: made.id, name: "Match the table", message: "Changed." },
        { id: other.id, name: "Second", message: "Two." },
      ],
    });
  });

  it("refuses to change or delete a built-in preset", async () => {
    const d = dir();
    const id = BUILTIN_PRESETS[0]!.id;
    await expect(savePreset(d, { id, name: "Mine", message: "Mine." })).rejects.toMatchObject({ code: "bad_request" });
    await expect(deletePreset(d, id)).rejects.toMatchObject({ code: "bad_request" });
    expect(await listPresets(d)).toEqual(BUILTIN_PRESETS);
  });

  it("checks the name, the message, the count and the number of presets", async () => {
    const d = dir();
    const bad = [
      { name: "", message: "m" },
      { name: "   ", message: "m" },
      { name: "x".repeat(61), message: "m" },
      { name: "n", message: "" },
      { name: "n", message: "x".repeat(4001) },
      { name: "n", message: "m", count: 0 },
      { name: "n", message: "m", count: 4 },
      { name: "n", message: "m", count: 1.5 },
      { name: 3, message: "m" },
    ];
    for (const b of bad) {
      await expect(savePreset(d, b as never), JSON.stringify(b)).rejects.toMatchObject({ code: "bad_request" });
    }
    await expect(savePreset(d, { id: "p00000000", name: "n", message: "m" })).rejects.toMatchObject({
      code: "not_found",
    });
    expect(await savePreset(d, { name: "x".repeat(60), message: "x".repeat(4000), count: 3 })).toBeTruthy();
    for (let i = 1; i < MAX_PRESETS; i++) await savePreset(d, { name: `P${i}`, message: "m" });
    await expect(savePreset(d, { name: "One too many", message: "m" })).rejects.toMatchObject({ code: "bad_request" });
  });

  it("deletes a project preset only", async () => {
    const d = dir();
    const a = await savePreset(d, { name: "A", message: "a" });
    const b = await savePreset(d, { name: "B", message: "b" });
    await deletePreset(d, a.id);
    expect((await readPresets(d)).map((p) => p.id)).toEqual([b.id]);
    await expect(deletePreset(d, a.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(deletePreset(d, "")).rejects.toMatchObject({ code: "bad_request" });
  });

  it("writes the file atomically: a failed rename leaves the old file whole and no temporary file", async () => {
    const d = dir();
    await savePreset(d, { name: "Kept", message: "k" });
    const before = readFileSync(file(d), "utf8");
    vi.spyOn(io, "rename").mockRejectedValueOnce(new Error("crash"));
    await expect(savePreset(d, { name: "Lost", message: "l" })).rejects.toThrow("crash");
    expect(readFileSync(file(d), "utf8")).toBe(before);
    expect(readdirSync(d).filter((f) => f.includes(TMP_MARK))).toEqual([]);
  });

  it("lists the built-in presets when the file does not parse, and refuses to save over it", async () => {
    const d = dir();
    await savePreset(d, { name: "A", message: "a" });
    writeFileSync(file(d), "{broken");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await listPresets(d)).toEqual(BUILTIN_PRESETS);
    expect(warn).toHaveBeenCalledTimes(1);
    await expect(savePreset(d, { name: "B", message: "b" })).rejects.toMatchObject({ code: "internal" });
    expect(readFileSync(file(d), "utf8")).toBe("{broken");
  });

  it("leaves out an entry of the file that is not valid", async () => {
    const d = dir();
    await savePreset(d, { name: "A", message: "a" });
    const v = JSON.parse(readFileSync(file(d), "utf8")) as { presets: unknown[] };
    v.presets.push({ id: "builtin:simplify", name: "x", message: "y" }, { id: "p12345678", name: "", message: "y" }, 5);
    writeFileSync(file(d), JSON.stringify(v));
    expect((await readPresets(d)).map((p) => p.name)).toEqual(["A"]);
  });
});
