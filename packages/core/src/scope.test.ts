import { mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_FILE } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";
import { cleanPath, createScope, docsIn } from "./scope.ts";
import { makeApp, writeApp } from "./testkit.ts";

function code(f: () => unknown): string {
  try {
    f();
  } catch (e) {
    return e instanceof OnsiteError ? e.code : `other: ${String(e)}`;
  }
  return "none";
}

let done: () => void = () => {};
afterEach(() => done());

function app() {
  const a = makeApp();
  done = a.done;
  return a.dir;
}

describe("scope", () => {
  // Loupe's TestScopeRefusesEveryPathOutsideSrc, for Onsite's paths.
  it("refuses every path outside the source folders", () => {
    const dir = app();
    const outside = mkdtempSync(path.join(tmpdir(), "onsite-outside-"));
    symlinkSync(outside, path.join(dir, "src", "escape"));
    symlinkSync(path.join(dir, ".env"), path.join(dir, "src", "env.ts"));
    const sc = createScope(dir);
    for (const p of [
      "",
      "/etc/passwd",
      path.join(dir, "src", "App.tsx"), // absolute, even inside src
      "C:/x/App.tsx",
      "package.json",
      "src/../package.json",
      "src/../../x.tsx",
      "./src/../.env",
      "src/.env",
      "src/.hidden/a.tsx",
      "src/node_modules/react/index.js",
      "src\\App.tsx",
      "src/run.sh",
      "src/escape/a.tsx", // a folder link that leaves src
      "src/escape/new/a.tsx", // a new file below it
      "src/env.ts", // a file link
      "vite.config.ts",
      "srcx/App.tsx",
      "src",
    ]) {
      expect(
        code(() => sc.writable(p)),
        p,
      ).toBe("out_of_scope");
    }
    for (const p of [
      "src/App.tsx",
      "src/components/New.tsx",
      "src/new/folder/Deep.css",
      "src//App.tsx",
      "src/./App.tsx",
    ]) {
      const abs = sc.writable(p);
      expect(abs.startsWith(path.join(dir, "src") + path.sep), p).toBe(true);
    }
  });

  it("works with several source folders", () => {
    const dir = app();
    writeApp(dir, "lib/ui/Button.tsx", "export const Button = () => null;\n");
    const sc = createScope(dir, ["src", "lib"]);
    expect(sc.src).toEqual(["src", "lib"]);
    expect(sc.writable("lib/ui/Button.tsx")).toBe(path.join(dir, "lib", "ui", "Button.tsx"));
    expect(code(() => sc.writable("other/x.tsx"))).toBe("out_of_scope");
    expect(sc.rel(path.join(dir, "lib", "ui", "Button.tsx"))).toBe("lib/ui/Button.tsx");
    expect(sc.rel(path.join(dir, "vite.config.ts"))).toBeNull();
    expect(sc.rel("/etc/passwd")).toBeNull();
  });

  it("refuses a file over MAX_FILE", () => {
    const dir = app();
    writeApp(dir, "src/big.ts", "x".repeat(MAX_FILE + 1));
    const sc = createScope(dir);
    expect(code(() => sc.writable("src/big.ts"))).toBe("too_large");
    expect(code(() => sc.readable("src/big.ts"))).toBe("too_large");
  });

  it("reads rule files and Markdown docs, but never writes them", () => {
    const dir = app();
    writeApp(dir, "AGENTS.md", "rules");
    writeApp(dir, "docs/guide.md", "guide");
    writeApp(dir, "node_modules/x/README.md", "no");
    writeApp(dir, ".github/notes.md", "no");
    const sc = createScope(dir);
    expect(sc.readable("AGENTS.md")).toBe(path.join(dir, "AGENTS.md"));
    expect(sc.readable("docs/guide.md")).toBe(path.join(dir, "docs", "guide.md"));
    expect(sc.readable("src/App.tsx")).toBe(path.join(dir, "src", "App.tsx"));
    expect(code(() => sc.readable("node_modules/x/README.md"))).toBe("out_of_scope");
    expect(code(() => sc.readable(".github/notes.md"))).toBe("out_of_scope");
    expect(code(() => sc.readable("package.json"))).toBe("out_of_scope");
    expect(code(() => sc.readable(".env"))).toBe("out_of_scope");
    expect(code(() => sc.writable("AGENTS.md"))).toBe("out_of_scope");
  });

  it("lists source files without hidden files, node_modules or links", async () => {
    const dir = app();
    writeApp(dir, "src/.secret.ts", "x");
    writeApp(dir, "src/node_modules/a.js", "x");
    writeApp(dir, "src/components/Card.tsx", "x");
    symlinkSync(path.join(dir, ".env"), path.join(dir, "src", "env.ts"));
    const sc = createScope(dir);
    expect(await sc.list("src")).toEqual(["src/App.tsx", "src/components/Card.tsx"]);
    expect(await sc.list("")).toEqual(["src/App.tsx", "src/components/Card.tsx"]);
    expect(await sc.list("src/components")).toEqual(["src/components/Card.tsx"]);
    expect(await sc.list("src/none")).toEqual([]);
    await expect(sc.list("..")).rejects.toMatchObject({ code: "out_of_scope" });
    await expect(sc.list("node_modules")).rejects.toMatchObject({ code: "out_of_scope" });
  });

  it("finds the rule files on the path of each file", async () => {
    const dir = app();
    writeApp(dir, "AGENTS.md", "root rules");
    writeApp(dir, "CLAUDE.md", "root claude");
    writeApp(dir, "src/components/AGENTS.md", "component rules");
    writeApp(dir, "src/pages/CLAUDE.md", "page rules");
    mkdirSync(path.join(dir, "src", "pages", "deep"), { recursive: true });
    const sc = createScope(dir);
    expect(await sc.rulesFor(["src/components/Card.tsx"])).toEqual([
      "AGENTS.md",
      "CLAUDE.md",
      "src/components/AGENTS.md",
    ]);
    expect(await sc.rulesFor(["src/components/Card.tsx", "src/pages/deep/Home.tsx", "../x.tsx"])).toEqual([
      "AGENTS.md",
      "CLAUDE.md",
      "src/components/AGENTS.md",
      "src/pages/CLAUDE.md",
    ]);
    expect(await sc.rulesFor([])).toEqual(["AGENTS.md", "CLAUDE.md"]);
  });

  it("cleans paths", () => {
    expect(cleanPath("src//a/./b.tsx")).toBe("src/a/b.tsx");
    expect(cleanPath("src/")).toBe("src");
    expect(code(() => cleanPath("src/../x"))).toBe("out_of_scope");
  });

  it("names the docs in the root and in docs/", () => {
    const dir = app();
    writeApp(dir, "README.md", "x");
    writeApp(dir, "docs/adr/0001.md", "x");
    writeApp(dir, "node_modules/x/README.md", "x");
    expect(docsIn(dir)).toEqual(["README.md", "docs/adr/0001.md"]);
  });
});
