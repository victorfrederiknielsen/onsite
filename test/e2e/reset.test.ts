// The playground reset (examples/react-app/scripts/reset.mjs) on a
// temporary git repository with the same layout as this one. It needs git,
// not Chrome, and nothing leaves this machine.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NotGitError, resetPlayground } from "../../examples/react-app/scripts/reset.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "..", "..", "examples", "react-app", "scripts", "reset.mjs");

const hasGit = spawnSync("git", ["--version"]).status === 0;

/** Runs git in a folder with a fixed identity, so commits work on any machine. */
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

const write = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

describe.skipIf(!hasGit)("the playground reset (a temporary git repository)", () => {
  let repo = "";
  let app = "";
  const read = (p: string) => readFileSync(join(repo, p), "utf8");

  beforeEach(() => {
    // The same layout as this repository: the app in examples/react-app, more files around it.
    repo = mkdtempSync(join(tmpdir(), "onsite-reset-"));
    app = join(repo, "examples", "react-app");
    write(join(repo, "README.md"), "root readme\n");
    write(join(repo, ".gitignore"), "node_modules/\n.onsite/\n*.log\n");
    write(join(app, "package.json"), "{}\n");
    write(join(app, "vite.config.ts"), "export default {};\n");
    write(join(app, "src", "App.tsx"), "export const App = 1;\n");
    write(join(app, "src", "pages", "Invoices.tsx"), "<h1>Invoices</h1>\n");
    write(join(app, "src", "pages", "Gone.tsx"), "deleted later\n");
    write(join(repo, "examples", "other-app", "src", "keep.ts"), "other app\n");
    write(join(repo, "packages", "core", "src", "core.ts"), "core\n");
    git(repo, "init", "-q");
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "pristine");

    // What a playground session leaves behind.
    write(join(app, "src", "pages", "Invoices.tsx"), "<h1>Kept take</h1>\n");
    rmSync(join(app, "src", "pages", "Gone.tsx"));
    write(join(app, "src", "components", "NewCard.tsx"), "a new file from a take\n");
    write(join(app, "src", "Staged.tsx"), "staged, never committed\n");
    git(repo, "add", join(app, "src", "Staged.tsx"));
    write(join(app, "src", "debug.log"), "ignored by git\n");
    write(join(app, ".onsite", "log.jsonl"), '{"type":"keep"}\n');
    write(join(app, ".onsite", "exports", "prompt.md"), "an export\n");

    // Changes outside the reset's paths: they must stay.
    write(join(app, "vite.config.ts"), "export default { changed: true };\n");
    write(join(app, "notes.txt"), "untracked, next to src\n");
    write(join(repo, "README.md"), "root readme, changed\n");
    write(join(repo, "scratch.txt"), "untracked at the root\n");
    write(join(repo, "examples", "other-app", "src", "keep.ts"), "other app, changed\n");
    write(join(repo, "examples", "other-app", "src", "new.ts"), "untracked in another src\n");
    write(join(repo, "packages", "core", "src", "core.ts"), "core, changed\n");
  });
  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it("brings src back to HEAD, deletes untracked files under src and deletes .onsite/", () => {
    const r = resetPlayground(app);

    expect(read("examples/react-app/src/pages/Invoices.tsx")).toBe("<h1>Invoices</h1>\n");
    expect(read("examples/react-app/src/pages/Gone.tsx")).toBe("deleted later\n");
    expect(existsSync(join(app, "src", "components", "NewCard.tsx"))).toBe(false);
    expect(existsSync(join(app, "src", "components"))).toBe(false);
    expect(existsSync(join(app, "src", "Staged.tsx"))).toBe(false);
    expect(existsSync(join(app, ".onsite"))).toBe(false);
    // git status under src is clean; the ignored file is not git's to judge.
    expect(git(app, "status", "--porcelain", "--", "src")).toBe("");

    expect(r.restored.sort()).toEqual(["src/pages/Gone.tsx", "src/pages/Invoices.tsx"]);
    expect(r.deleted.sort()).toEqual(["src/Staged.tsx", "src/components/NewCard.tsx"]);
    expect(r.onsite).toBe(true);
  });

  it("touches nothing outside src and .onsite/", () => {
    resetPlayground(app);

    expect(read("examples/react-app/vite.config.ts")).toBe("export default { changed: true };\n");
    expect(read("examples/react-app/notes.txt")).toBe("untracked, next to src\n");
    expect(read("README.md")).toBe("root readme, changed\n");
    expect(read("scratch.txt")).toBe("untracked at the root\n");
    expect(read("examples/other-app/src/keep.ts")).toBe("other app, changed\n");
    expect(read("examples/other-app/src/new.ts")).toBe("untracked in another src\n");
    expect(read("packages/core/src/core.ts")).toBe("core, changed\n");
    // A file that git ignores stays, even under src.
    expect(read("examples/react-app/src/debug.log")).toBe("ignored by git\n");
  });

  it("runs as a script and prints what it reset; a second run has nothing to do", () => {
    // The script resets the app folder that holds it, so put a copy in the
    // temporary app. The copy is untracked and outside src, so it stays.
    cpSync(script, join(app, "scripts", "reset.mjs"));
    const run = () => spawnSync(process.execPath, [join(app, "scripts", "reset.mjs")], { cwd: repo, encoding: "utf8" });

    const first = run();
    expect(first.status).toBe(0);
    expect(first.stdout).toContain("restored src/pages/Invoices.tsx");
    expect(first.stdout).toContain("deleted src/components/NewCard.tsx");
    expect(first.stdout).toContain("deleted .onsite/");
    expect(existsSync(join(app, "scripts", "reset.mjs"))).toBe(true);

    const second = run();
    expect(second.status).toBe(0);
    expect(second.stdout).toContain("Nothing to reset");
  });

  it("refuses to run, with a clear message, outside a git checkout", () => {
    const loose = mkdtempSync(join(tmpdir(), "onsite-reset-nogit-"));
    try {
      write(join(loose, "src", "App.tsx"), "x\n");
      write(join(loose, ".onsite", "log.jsonl"), "{}\n");
      expect(() => resetPlayground(loose)).toThrow(NotGitError);
      expect(() => resetPlayground(loose)).toThrow(/not inside a git checkout/);
      // It refused before it deleted anything.
      expect(existsSync(join(loose, ".onsite", "log.jsonl"))).toBe(true);

      cpSync(script, join(loose, "scripts", "reset.mjs"));
      const r = spawnSync(process.execPath, [join(loose, "scripts", "reset.mjs")], { encoding: "utf8" });
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("Reset refused");
      expect(r.stderr).toContain("not inside a git checkout");
    } finally {
      rmSync(loose, { recursive: true, force: true });
    }
  });
});
