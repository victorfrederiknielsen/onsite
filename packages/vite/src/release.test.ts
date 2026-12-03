import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type Manifest,
  nextVersion,
  PUBLISHED_EXPORTS,
  packedFiles,
  publishedManifest,
  type ReleaseState,
  releaseProblems,
} from "./release.ts";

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
    // A test tarball stays private: only the publish step removes it.
    expect(pub.private).toBe(true);
  });

  it("drops private only for a publish, and publishes the scoped package publicly", () => {
    const pub = publishedManifest(workspace, { publish: true });
    expect(pub.private).toBeUndefined();
    expect(pub.publishConfig).toEqual({ access: "public" });
    expect(pub.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pub.version).not.toBe("0.0.0");
    // The workspace manifest stays private, so a plain `npm publish` in packages/vite refuses.
    expect(workspace.private).toBe(true);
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

describe("the checks before a publish (releaseProblems)", () => {
  const ready: ReleaseState = {
    version: "0.2.0",
    published: ["0.1.0", "0.1.1"],
    dirty: [],
    tagged: false,
    unpushed: false,
  };

  it("lets a new, committed, pushed version go", () => {
    expect(releaseProblems(ready)).toEqual([]);
  });

  it("refuses a version that is on npm or tagged already", () => {
    expect(releaseProblems({ ...ready, version: "0.1.1", tagged: true }).join(" ")).toMatch(
      /already on npm.*tag v0\.1\.1 exists/,
    );
  });

  it("refuses 0.0.0 and a version that is not x.y.z", () => {
    expect(releaseProblems({ ...ready, version: "0.0.0" })).toHaveLength(1);
    expect(releaseProblems({ ...ready, version: "1.0" })).toHaveLength(1);
  });

  it("refuses uncommitted changes and names a few of them", () => {
    const dirty = ["a", "b", "c", "d", "e", "f", "g"].map((f) => `packages/vite/src/${f}.ts`);
    const [p] = releaseProblems({ ...ready, dirty });
    expect(p).toContain("packages/vite/src/a.ts");
    expect(p).toContain("and 2 more");
  });

  it("refuses when HEAD is not pushed", () => {
    expect(releaseProblems({ ...ready, unpushed: true })[0]).toContain("Push");
  });
});

describe("the version that a release sets (nextVersion)", () => {
  it("bumps patch, minor and major", () => {
    expect(nextVersion("0.1.2", "patch")).toBe("0.1.3");
    expect(nextVersion("0.1.2", "minor")).toBe("0.2.0");
    expect(nextVersion("0.1.2", "major")).toBe("1.0.0");
  });

  it("takes an exact version only when it is above the current one", () => {
    expect(nextVersion("0.1.2", "0.1.10")).toBe("0.1.10");
    expect(nextVersion("0.1.2", "1.0.0")).toBe("1.0.0");
    expect(nextVersion("0.1.2", "0.1.2")).toBeNull();
    expect(nextVersion("0.1.2", "0.1.1")).toBeNull();
    expect(nextVersion("0.1.2", "0.0.9")).toBeNull();
  });

  it("refuses other words and versions that are not major.minor.patch", () => {
    expect(nextVersion("0.1.2", "next")).toBeNull();
    expect(nextVersion("0.1.2", "1.0")).toBeNull();
    expect(nextVersion("0.1.2", "1.0.0-beta.1")).toBeNull();
    expect(nextVersion("0.0.0-stage", "patch")).toBeNull();
  });
});
