import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DOCK_ANCHORS, dockAnchor, readPrefs, writePrefs } from "./prefs.ts";

let dir = "";
const file = () => path.join(dir, "prefs.json");

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "onsite-prefs-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("prefs", () => {
  it("knows the six dock anchors, and falls back to bottom-right for anything else", () => {
    expect(DOCK_ANCHORS).toHaveLength(6);
    for (const a of DOCK_ANCHORS) expect(dockAnchor(a)).toBe(a);
    for (const v of ["middle", "", 3, null, undefined, {}]) expect(dockAnchor(v)).toBe("bottom-right");
  });

  it("saves the dock with the scheme, and reads it back", async () => {
    expect(await writePrefs(dir, { scheme: "dark", dock: "top-left" })).toEqual({ scheme: "dark", dock: "top-left" });
    expect(await readPrefs(dir)).toEqual({ scheme: "dark", dock: "top-left" });
    expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({ scheme: "dark", dock: "top-left" });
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
