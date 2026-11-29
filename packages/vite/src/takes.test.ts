import { describe, expect, it } from "vitest";
import { Shown, toFiles } from "./takes.ts";

const root = "/app";
const folders = ["/app/src", "/app/lib"];

describe("toFiles", () => {
  it("keeps only files in the source folders", () => {
    const got = toFiles(
      root,
      folders,
      new Map([
        ["src/Card.tsx", "card"],
        ["lib/util.ts", "util"],
        ["src/../vite.config.ts", "x"],
        ["/etc/passwd", "x"],
        ["package.json", "x"],
        ["srcx/A.tsx", "x"],
      ]),
    );
    expect([...got]).toEqual([
      ["/app/src/Card.tsx", "card"],
      ["/app/lib/util.ts", "util"],
    ]);
  });
});

describe("Shown", () => {
  it("serves the take's files and changes only the overlaid ones", () => {
    const s = new Shown();
    expect(s.get("/app/src/Card.tsx")).toBeUndefined();

    const t1 = new Map([
      ["/app/src/Card.tsx", "one"],
      ["/app/src/styles.css", "css one"],
    ]);
    expect(s.set(["t1"], t1)).toEqual(["/app/src/Card.tsx", "/app/src/styles.css"]);
    expect(s.get("/app/src/Card.tsx")).toBe("one");
    expect(s.get("/app/src/Other.tsx")).toBeUndefined();

    // Take 2 changes the card and the list, and leaves the style as the disk has it.
    const t2 = new Map([
      ["/app/src/Card.tsx", "two"],
      ["/app/src/List.tsx", "list"],
    ]);
    expect(s.set(["t2"], t2)).toEqual(["/app/src/Card.tsx", "/app/src/List.tsx", "/app/src/styles.css"]);

    // The same take again changes nothing; back to the original changes its files.
    expect(s.set(["t2"], new Map(t2))).toEqual([]);
    expect(s.set([], new Map())).toEqual(["/app/src/Card.tsx", "/app/src/List.tsx"]);
    expect(s.ids).toEqual([]);
    expect(s.get("/app/src/Card.tsx")).toBeUndefined();
  });

  it("changes only the files of the run that switched when two runs show takes (T-019)", () => {
    const s = new Shown();
    s.set(
      ["a1", "b1"],
      new Map([
        ["/app/src/Card.tsx", "card a1"],
        ["/app/src/Chart.tsx", "chart b1"],
      ]),
    );
    // Run a switches to its take 2; run b's chart stays as it is.
    expect(
      s.set(
        ["a2", "b1"],
        new Map([
          ["/app/src/Card.tsx", "card a2"],
          ["/app/src/Chart.tsx", "chart b1"],
        ]),
      ),
    ).toEqual(["/app/src/Card.tsx"]);
    expect(s.ids).toEqual(["a2", "b1"]);
  });

  it("resolves a file that only the take has", () => {
    const s = new Shown();
    s.set(["t1"], new Map([["/app/src/components/Note.tsx", "note"]]));
    const disk = new Set(["/app/src/App.tsx", "/app/src/components/Card.tsx"]);
    const exists = (p: string) => disk.has(p);
    expect(s.resolveNew("./components/Note", "/app/src/App.tsx", exists)).toBe("/app/src/components/Note.tsx");
    expect(s.resolveNew("./Note.tsx", "/app/src/components/Card.tsx", exists)).toBe("/app/src/components/Note.tsx");
    // Files on disk and packages are Vite's to resolve.
    expect(s.resolveNew("./components/Card", "/app/src/App.tsx", exists)).toBeNull();
    expect(s.resolveNew("react", "/app/src/App.tsx", exists)).toBeNull();
  });
});
