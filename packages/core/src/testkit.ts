// Helpers for core's tests: a temp app folder and small file helpers.
// Tests only; index.ts does not export it.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PageContext } from "./contracts.ts";

/** The first contents of src/App.tsx in a test app. */
export const ORIG = "export const App = () => <h1>Hi</h1>;\n";

/** A temp app folder: src/App.tsx, src/components/, package.json and a secret .env next to src. */
export function makeApp(): { dir: string; done: () => void } {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "onsite-core-")));
  mkdirSync(path.join(dir, "src", "components"), { recursive: true });
  writeFileSync(path.join(dir, "src", "App.tsx"), ORIG);
  writeFileSync(path.join(dir, "package.json"), '{"name":"x"}');
  writeFileSync(path.join(dir, ".env"), "SECRET=1");
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Reads a file of the app, or "<none>". */
export function readApp(dir: string, rel: string): string {
  try {
    return readFileSync(path.join(dir, rel), "utf8");
  } catch {
    return "<none>";
  }
}

/** Writes a file of the app, making its folders. */
export function writeApp(dir: string, rel: string, text: string): void {
  mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  writeFileSync(path.join(dir, rel), text);
}

/** A page context with one selected element. */
export function pageContext(over: Partial<PageContext> = {}): PageContext {
  return {
    selection: [{ src: "src/App.tsx:1:27", comp: "App", tag: "h1", html: "<h1>Hi</h1>", w: 200, h: 40 }],
    page: {
      route: "/",
      title: "Test app",
      viewport: { w: 1280, h: 800 },
      scheme: "light",
      outline: "h1: Hi",
      text: "Hi",
      cut: false,
    },
    ...over,
  };
}
