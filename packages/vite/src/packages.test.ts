import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { basePackages } from "@onsite/agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installedOf } from "./packages.ts";

let dir = "";
const pkg = (v: unknown) => writeFileSync(path.join(dir, "package.json"), JSON.stringify(v));

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "onsite-packages-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("the base's packages in the app's package.json (T-027)", () => {
  it("finds them in dependencies and devDependencies, in the base's order", async () => {
    pkg({
      dependencies: { react: "^19.0.0", "lucide-react": "^0.400.0" },
      devDependencies: { tailwindcss: "^4.0.0" },
      peerDependencies: { clsx: "^2.0.0" },
    });
    expect(await installedOf(dir, basePackages("shadcn"))).toEqual(["tailwindcss", "lucide-react"]);
    expect(await installedOf(dir, basePackages("radix"))).toEqual([]);
  });

  it("lists none without a package.json, or with one that does not parse or holds odd fields", async () => {
    expect(await installedOf(dir, basePackages("material"))).toEqual([]);
    writeFileSync(path.join(dir, "package.json"), "{not json");
    expect(await installedOf(dir, basePackages("material"))).toEqual([]);
    pkg({ dependencies: ["@mui/material"], devDependencies: null });
    expect(await installedOf(dir, basePackages("material"))).toEqual([]);
    pkg(["@mui/material"]);
    expect(await installedOf(dir, basePackages("material"))).toEqual([]);
  });
});
