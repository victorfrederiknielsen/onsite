import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Manifest, PUBLISHED_EXPORTS, packedFiles, publishedManifest } from "./release.ts";

const workspace = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as Manifest;

describe("the published manifest", () => {
  it("points exports at dist/ and drops the scripts and the devDependencies", () => {
    const pub = publishedManifest(workspace);
    expect(pub.exports).toEqual(PUBLISHED_EXPORTS);
    expect(pub.scripts).toBeUndefined();
    expect(pub.devDependencies).toBeUndefined();
    // No workspace package is a runtime dependency: the build bundles them in.
    expect(Object.keys(pub.dependencies as object).filter((d) => d.startsWith("@onsite/"))).toEqual([]);
    expect(pub.peerDependencies).toEqual(workspace.peerDependencies);
    expect(pub.engines).toEqual(workspace.engines);
    // Onsite is not published until the person says so.
    expect(pub.private).toBe(true);
  });

  it("leaves the workspace manifest as it is", () => {
    const before = structuredClone(workspace);
    publishedManifest(workspace);
    expect(workspace).toEqual(before);
    expect((workspace.exports as Record<string, string>)["."]).toBe("./src/index.ts");
  });

  it("packs the built files, the README and the license", () => {
    expect(packedFiles(workspace)).toEqual([
      "dist/index.mjs",
      "dist/index.d.mts",
      "dist/overlay.js",
      "LICENSE",
      "README.md",
    ]);
  });
});
