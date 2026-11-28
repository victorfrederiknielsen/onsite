import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_FILE } from "./contracts.ts";
import { discoverSkills, frontMatter, projectFolders, skillReader } from "./skills.ts";

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const f of cleanups.splice(0)) f();
});

/** A temp folder with an app and a home folder side by side. */
function setup() {
  const top = realpathSync(mkdtempSync(path.join(tmpdir(), "onsite-skills-")));
  cleanups.push(() => rmSync(top, { recursive: true, force: true }));
  const root = path.join(top, "app");
  const home = path.join(top, "home");
  mkdirSync(root, { recursive: true });
  mkdirSync(home, { recursive: true });
  return { top, root, home };
}

function write(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const skill = (name: string, description: string, body = "Do the thing.") =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\n${body}\n`;

describe("frontMatter", () => {
  it("reads simple key: value lines, quoted values and blocks", () => {
    const text = [
      "\uFEFF---",
      "name: design-system",
      'description: "Use the \\"house\\" tokens"',
      "license: 'it''s MIT'",
      "version: 2 # a comment",
      "metadata:",
      "  nested: left out",
      "folded: >",
      "  one line",
      "  and the next",
      "literal: |",
      "  first",
      "  second",
      "---",
      "name: not front matter",
    ].join("\r\n");
    expect(frontMatter(text)).toEqual({
      name: "design-system",
      description: 'Use the "house" tokens',
      license: "it's MIT",
      version: "2",
      metadata: "",
      folded: "one line and the next",
      literal: "first\nsecond",
    });
  });

  it("returns null without front matter or without its end", () => {
    expect(frontMatter("# Title\nname: x")).toBeNull();
    expect(frontMatter("---\nname: x\n")).toBeNull();
  });
});

describe("projectFolders", () => {
  it("walks up from the Vite root to the folder that holds .git", () => {
    const { top } = setup();
    const app = path.join(top, "repo", "apps", "web");
    mkdirSync(app, { recursive: true });
    mkdirSync(path.join(top, "repo", ".git"));
    expect(projectFolders(app)).toEqual([app, path.join(top, "repo", "apps"), path.join(top, "repo")]);
  });

  it("gives the Vite root only when no .git is above it", () => {
    const { root } = setup();
    expect(projectFolders(root)).toEqual([root]);
  });
});

describe("discoverSkills", () => {
  it("finds project and user skills one level deep, with their defaults", async () => {
    const { root, home } = setup();
    write(path.join(root, ".claude/skills/design/SKILL.md"), skill("design-system", "The house tokens."));
    write(path.join(root, ".claude/skills/copy/SKILL.md"), skill("ui-copy", "How we write.\n"));
    write(path.join(root, ".claude/skills/deep/inner/SKILL.md"), skill("too-deep", "Two levels down."));
    write(path.join(home, ".claude/skills/frontend/SKILL.md"), skill("frontend-design", "Bold design."));
    const found = await discoverSkills({ root, home });
    expect(found.map((f) => f.info)).toEqual([
      {
        id: "project:ui-copy",
        name: "ui-copy",
        description: "How we write.",
        source: "project",
        path: ".claude/skills/copy",
        enabled: true,
      },
      {
        id: "project:design-system",
        name: "design-system",
        description: "The house tokens.",
        source: "project",
        path: ".claude/skills/design",
        enabled: true,
      },
      {
        id: "user:frontend-design",
        name: "frontend-design",
        description: "Bold design.",
        source: "user",
        path: "~/.claude/skills/frontend",
        enabled: false,
      },
    ]);
    expect(found[0]!.dir).toBe(path.join(root, ".claude/skills/copy"));
  });

  it("follows the toggles from the prefs over the defaults", async () => {
    const { root, home } = setup();
    write(path.join(root, ".claude/skills/a/SKILL.md"), skill("a", "A."));
    write(path.join(home, ".claude/skills/b/SKILL.md"), skill("b", "B."));
    const found = await discoverSkills({ root, home, prefs: { "project:a": false, "user:b": true } });
    expect(found.map((f) => [f.info.id, f.info.enabled])).toEqual([
      ["project:a", false],
      ["user:b", true],
    ]);
  });

  it("skips a folder without a valid SKILL.md", async () => {
    const { root, home } = setup();
    const dir = path.join(root, ".claude/skills");
    write(path.join(dir, "ok/SKILL.md"), skill("ok", "Fine."));
    mkdirSync(path.join(dir, "empty"));
    write(path.join(dir, "no-front/SKILL.md"), "# Just a title\n");
    write(path.join(dir, "no-name/SKILL.md"), "---\ndescription: No name.\n---\n");
    write(path.join(dir, "no-desc/SKILL.md"), "---\nname: no-desc\n---\n");
    write(path.join(dir, "bad-name/SKILL.md"), skill("../evil", "Bad name."));
    write(path.join(dir, ".hidden/SKILL.md"), skill("hidden", "Hidden folder."));
    write(path.join(dir, "big/SKILL.md"), skill("big", "Too big.", "x".repeat(MAX_FILE)));
    write(path.join(dir, "file.md"), skill("file", "Not a folder."));
    write(path.join(dir, "dupe/SKILL.md"), skill("ok", "Same name as ok; its folder sorts first."));
    const found = await discoverSkills({ root, home });
    // Two folders give the name "ok": the first folder by name wins.
    expect(found.map((f) => [f.info.id, f.info.path])).toEqual([["project:ok", ".claude/skills/dupe"]]);
  });

  it("never follows a symbolic link out of a skills folder", async () => {
    const { top, root, home } = setup();
    const outside = path.join(top, "outside");
    write(path.join(outside, "SKILL.md"), skill("outside", "Lives elsewhere."));
    write(path.join(top, "loose", "SKILL.md"), skill("loose", "A linked SKILL.md."));
    const dir = path.join(root, ".claude/skills");
    write(path.join(dir, "real/SKILL.md"), skill("real", "Inside."));
    symlinkSync(outside, path.join(dir, "linked-out"));
    symlinkSync(path.join(dir, "real"), path.join(dir, "linked-in"));
    mkdirSync(path.join(dir, "file-link"));
    symlinkSync(path.join(top, "loose", "SKILL.md"), path.join(dir, "file-link", "SKILL.md"));
    const found = await discoverSkills({ root, home });
    // linked-in points inside the folder, at a skill that is already found.
    expect(found.map((f) => f.info.id)).toEqual(["project:real"]);
  });

  it("finds skills up to the folder that holds .git, the nearest first", async () => {
    const { top, home } = setup();
    const repo = path.join(top, "repo");
    const app = path.join(repo, "apps", "web");
    mkdirSync(path.join(repo, ".git"), { recursive: true });
    write(path.join(app, ".claude/skills/a/SKILL.md"), skill("shared", "From the app."));
    write(path.join(repo, ".claude/skills/a/SKILL.md"), skill("shared", "From the repository."));
    write(path.join(repo, ".claude/skills/b/SKILL.md"), skill("repo-only", "Only at the top."));
    write(path.join(top, ".claude/skills/c/SKILL.md"), skill("above", "Above the repository."));
    const found = await discoverSkills({ root: app, home });
    expect(found.map((f) => [f.info.id, f.info.description, f.info.path])).toEqual([
      ["project:shared", "From the app.", ".claude/skills/a"],
      ["project:repo-only", "Only at the top.", "../../.claude/skills/b"],
    ]);
  });

  it("keeps the home folder's skills as user skills when the project is the home folder", async () => {
    const { home } = setup();
    mkdirSync(path.join(home, ".git"));
    write(path.join(home, ".claude/skills/mine/SKILL.md"), skill("mine", "Mine."));
    const found = await discoverSkills({ root: home, home });
    expect(found.map((f) => [f.info.id, f.info.enabled])).toEqual([["user:mine", false]]);
  });

  it("gives none when no skills folder exists", async () => {
    const { root, home } = setup();
    expect(await discoverSkills({ root, home })).toEqual([]);
  });
});

describe("skillReader", () => {
  async function reader() {
    const { top, root, home } = setup();
    const dir = path.join(root, ".claude/skills/design");
    write(path.join(dir, "SKILL.md"), skill("design-system", "The house tokens.", "Read reference.md."));
    write(path.join(dir, "reference.md"), "# Tokens\n");
    write(path.join(dir, "docs/forms.md"), "# Forms\n");
    write(path.join(dir, "scripts/build.sh"), "#!/bin/sh\necho hi\n");
    write(path.join(dir, ".secret"), "token");
    write(path.join(dir, "logo.png"), "PNG\0\0data");
    write(path.join(dir, "big.md"), "x".repeat(MAX_FILE + 1));
    mkdirSync(path.join(dir, "folder"));
    write(path.join(top, "outside.md"), "outside");
    symlinkSync(path.join(top, "outside.md"), path.join(dir, "out-link.md"));
    symlinkSync(path.join(dir, "reference.md"), path.join(dir, "in-link.md"));
    write(path.join(home, ".claude/skills/off/SKILL.md"), skill("off-skill", "Turned off."));
    const found = await discoverSkills({ root, home });
    return skillReader(found.filter((f) => f.info.enabled));
  }

  it("reads SKILL.md and other text files of a turned-on skill", async () => {
    const r = await reader();
    expect(r.skills.map((s) => s.id)).toEqual(["project:design-system"]);
    expect(await r.read("project:design-system")).toContain("Read reference.md.");
    expect(await r.read("design-system", "reference.md")).toBe("# Tokens\n");
    expect(await r.read("project:design-system", "docs/forms.md")).toBe("# Forms\n");
    expect(await r.read("project:design-system", "./in-link.md")).toBe("# Tokens\n");
    // A script is text: it can be read, never run.
    expect(await r.read("project:design-system", "scripts/build.sh")).toContain("echo hi");
    expect(await r.files("project:design-system")).toEqual([
      "big.md",
      "docs/forms.md",
      "logo.png",
      "reference.md",
      "scripts/build.sh",
    ]);
  });

  it("refuses a turned-off or unknown skill", async () => {
    const r = await reader();
    await expect(r.read("user:off-skill")).rejects.toMatchObject({ code: "not_found" });
    await expect(r.read("project:nope")).rejects.toMatchObject({
      code: "not_found",
      message: expect.stringContaining("project:design-system"),
    });
  });

  it("refuses .., an absolute path, a hidden file, a link out, a folder, a binary and a large file", async () => {
    const r = await reader();
    const s = "project:design-system";
    for (const file of ["../../../package.json", "docs/../../x.md", "/etc/passwd", "C:/x.md", "a\\b.md", ".secret"]) {
      await expect(r.read(s, file), file).rejects.toMatchObject({ code: "out_of_scope" });
    }
    await expect(r.read(s, "out-link.md")).rejects.toMatchObject({
      code: "out_of_scope",
      message: expect.stringContaining("link"),
    });
    await expect(r.read(s, "folder")).rejects.toMatchObject({ code: "out_of_scope" });
    await expect(r.read(s, "logo.png")).rejects.toMatchObject({ code: "out_of_scope" });
    await expect(r.read(s, "big.md")).rejects.toMatchObject({ code: "too_large" });
    await expect(r.read(s, "missing.md")).rejects.toMatchObject({ code: "not_found" });
  });
});
