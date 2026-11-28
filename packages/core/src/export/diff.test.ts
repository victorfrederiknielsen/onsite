import { describe, expect, it } from "vitest";
import { addedLines, changedLines, countLines, diffLines, fileStat, splitLines, unifiedDiff } from "./diff.ts";

/** Applies a diff to a, to check that it gives b. */
function apply(a: string[], edits: ReturnType<typeof diffLines>): string[] {
  const out: string[] = [];
  let i = 0;
  for (const e of edits) {
    if (e.op === "+") out.push(e.line);
    else {
      expect(a[i]).toBe(e.line);
      if (e.op === "=") out.push(e.line);
      i++;
    }
  }
  expect(i).toBe(a.length);
  return out;
}

describe("diffLines", () => {
  it("turns a into b with the fewest edits", () => {
    const a = splitLines("a\nb\nc\na\nb\nb\na\n");
    const b = splitLines("c\nb\na\nb\na\nc\n");
    const edits = diffLines(a, b);
    expect(apply(a, edits)).toEqual(b);
    // The classic Myers example has 5 edits.
    expect(edits.filter((e) => e.op !== "=").length).toBe(5);
  });

  it("handles empty files and identical files", () => {
    expect(diffLines([], [])).toEqual([]);
    expect(diffLines([], ["x\n"])).toEqual([{ op: "+", line: "x\n" }]);
    expect(diffLines(["x\n"], [])).toEqual([{ op: "-", line: "x\n" }]);
    expect(diffLines(["x\n", "y"], ["x\n", "y"]).every((e) => e.op === "=")).toBe(true);
  });

  it("gives a valid diff for random files", () => {
    let seed = 7;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 50; round++) {
      const a = Array.from({ length: Math.floor(rand() * 30) }, () => `${Math.floor(rand() * 5)}\n`);
      const b = Array.from({ length: Math.floor(rand() * 30) }, () => `${Math.floor(rand() * 5)}\n`);
      expect(apply(a, diffLines(a, b))).toEqual(b);
    }
  });
});

describe("counts and lines", () => {
  it("counts added and removed lines", () => {
    expect(countLines("a\nb\nc\n", "a\nB\nc\nd\n")).toEqual({ added: 2, removed: 1 });
    expect(countLines(null, "a\nb\n")).toEqual({ added: 2, removed: 0 });
    expect(fileStat({ path: "src/A.tsx", before: null, after: "x\n" })).toEqual({
      path: "src/A.tsx",
      status: "added",
      added: 1,
      removed: 0,
    });
  });

  it("finds the lines that a write changed, as Loupe does", () => {
    expect(changedLines("a\nb\nc\n", "a\nB\nc\n")).toEqual({ from: 2, to: 2 });
    expect(changedLines("a\nb\nc\n", "a\nc\n")).toEqual({ from: 2, to: 1 });
    expect(changedLines("", "x\ny\n")).toEqual({ from: 1, to: 2 });
  });

  it("finds the added lines of the new file", () => {
    expect(addedLines("a\nb\nc\n", "a\nX\nb\nc\nY\n")).toEqual([2, 5]);
  });
});

describe("unifiedDiff", () => {
  it("writes hunks with context and counts", () => {
    const before = `${Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join("\n")}\n`;
    const after = before.replace("line 2\n", "line two\n").replace("line 11\n", "");
    const d = unifiedDiff("src/A.tsx", before, after);
    expect(d.added).toBe(1);
    expect(d.removed).toBe(2);
    expect(d.diff).toBe(
      [
        "--- a/src/A.tsx",
        "+++ b/src/A.tsx",
        "@@ -1,5 +1,5 @@",
        " line 1",
        "-line 2",
        "+line two",
        " line 3",
        " line 4",
        " line 5",
        "@@ -8,5 +8,4 @@",
        " line 8",
        " line 9",
        " line 10",
        "-line 11",
        " line 12",
        "",
      ].join("\n"),
    );
  });

  it("marks a new file and a missing last newline", () => {
    expect(unifiedDiff("src/N.tsx", null, "a\nb").diff).toBe(
      ["--- /dev/null", "+++ b/src/N.tsx", "@@ -0,0 +1,2 @@", "+a", "+b", "\\ No newline at end of file", ""].join(
        "\n",
      ),
    );
    expect(unifiedDiff("src/A.tsx", "same\n", "same\n")).toEqual({ diff: "", added: 0, removed: 0 });
  });
});
