// Helpers for core's tests: a temp app folder and small file helpers.
// Tests only; index.ts does not export it.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PageContext, Tool, ToolResult, Workspace } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";
import { fence } from "./fence.ts";

/**
 * A small tool set over a workspace, as the agent package's createTools
 * makes it: refusals are results, never throws.
 */
export function testTools(ws: Workspace): Tool[] {
  const wrap =
    (fn: (a: Record<string, unknown>) => Promise<string>) =>
    async (input: unknown): Promise<ToolResult> => {
      try {
        return { text: await fn((input ?? {}) as Record<string, unknown>) };
      } catch (e) {
        if (e instanceof OnsiteError)
          return { text: JSON.stringify({ error: e.message, code: e.code }), isError: true };
        throw e;
      }
    };
  const take = (a: Record<string, unknown>) => (typeof a.take === "number" ? a.take : undefined);
  const schema = { type: "object" };
  return [
    {
      name: "src_list",
      description: "list",
      inputSchema: schema,
      call: wrap(async (a) => JSON.stringify({ files: await ws.list(String(a.dir ?? "")) })),
    },
    {
      name: "src_read",
      description: "read",
      inputSchema: schema,
      call: wrap(async (a) => fence("file", String(a.path), await ws.read(String(a.path), take(a)))),
    },
    {
      name: "src_write",
      description: "write",
      inputSchema: schema,
      call: wrap(async (a) => JSON.stringify(await ws.write(String(a.path), String(a.content), take(a) as number))),
    },
    {
      name: "src_edit",
      description: "edit",
      inputSchema: schema,
      call: wrap(async (a) =>
        JSON.stringify(await ws.edit(String(a.path), String(a.old), String(a.new), take(a) as number)),
      ),
    },
  ];
}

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

/**
 * The bytes of a small JPEG header with a frame of w × h pixels: enough for
 * the core's checks, which read the size and never decode the picture.
 */
export function fakeJpeg(w: number, h: number): Buffer {
  const app0 = [
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ];
  const sof0 = [
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    h >> 8,
    h & 0xff,
    w >> 8,
    w & 0xff,
    0x03,
    1,
    0x22,
    0,
    2,
    0x11,
    1,
    3,
    0x11,
    1,
  ];
  return Buffer.from([0xff, 0xd8, ...app0, ...sof0, 0xff, 0xd9]);
}

/** A picture of a look as the overlay posts it: a JPEG data URL with its size. */
export function lookImage(w: number, h: number): { data: string; w: number; h: number } {
  return { data: `data:image/jpeg;base64,${fakeJpeg(w, h).toString("base64")}`, w, h };
}
