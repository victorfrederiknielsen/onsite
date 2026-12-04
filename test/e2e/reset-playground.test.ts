// "Reset playground" in a real Chrome, end to end. The test copies the
// example app into a temporary git repository, so the reset never touches
// the real checkout. The dev server loads a config file, as `npm run dev`
// does, so server.restart() makes a new Onsite plugin and a new core, with
// the fake agent. The test keeps a take, leaves a second take shown,
// presses "Reset playground", and checks the disk, the page and the thread.

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as netServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Script } from "@onsite/agent";
import type { ThreadState } from "@onsite/core";
import type { Browser, Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chrome, context, HOST, launch, route } from "./harness.ts";

const here = dirname(fileURLToPath(import.meta.url));
const example = join(here, "..", "..", "examples", "react-app");
const FILE = "src/pages/Customers.tsx";
const NEW_FILE = "src/components/Welcome.tsx";

const hasGit = spawnSync("git", ["--version"]).status === 0;

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

/** A free TCP port on 127.0.0.1. The config names it, so a restart listens on the same port. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = netServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });
}

/**
 * The dev server's config for the copy: the Onsite plugin with a fresh core
 * and the fake agent at each start, the playground plugin, and React. Each
 * core writes "open N" and "close N" to a file, so the test can see the order.
 */
const config = (port: number, scriptFile: string, eventsFile: string) => `
import { appendFileSync, readFileSync } from "node:fs";
import { createTools, FakeAgent } from "@onsite/agent";
import { createCore } from "@onsite/core";
import { createPlugin } from "@useonsite/vite/internal";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { playground } from "./playground.ts";

const g = globalThis;
g.__resetE2eCores = (g.__resetE2eCores ?? 0);

export default defineConfig({
  logLevel: "silent",
  cacheDir: ".vite",
  plugins: [
    createPlugin({}, {
      core: async (o) => {
        const n = ++g.__resetE2eCores;
        const agent = new FakeAgent(() => JSON.parse(readFileSync(${JSON.stringify(scriptFile)}, "utf8")));
        const core = await createCore({ root: o.root, src: o.src, agent, makeTools: createTools });
        appendFileSync(${JSON.stringify(eventsFile)}, "open " + n + "\\n");
        // close() runs again when the old server closes; it does nothing then, so note the first only.
        const close = core.close.bind(core);
        let closed = false;
        core.close = async () => {
          await close();
          if (!closed) appendFileSync(${JSON.stringify(eventsFile)}, "close " + n + "\\n");
          closed = true;
        };
        return core;
      },
    }),
    playground(),
    react(),
  ],
  server: { host: "127.0.0.1", port: ${port}, strictPort: true },
});
`;

describe.skipIf(!chrome || !hasGit)("Reset playground (real Chrome, a copy in a temporary git repository)", () => {
  let root = "";
  let url = "";
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;
  const scriptFile = () => `${root}.script.json`;
  const eventsFile = () => `${root}.events.txt`;
  const disk = (p: string) => readFileSync(join(root, p), "utf8");
  const head = (p: string) => git(root, "show", `HEAD:${p}`);
  const state = () => route<ThreadState>(page, "GET", "state");
  const idle = () => expect.poll(async () => (await state()).running.length, { timeout: 10_000 }).toBe(0);
  const h1 = (text: string) =>
    page.waitForFunction((t) => document.querySelector("h1")?.textContent === t, text, { timeout: 20_000 });
  const script = (s: Script) => writeFileSync(scriptFile(), JSON.stringify(s));

  beforeAll(async () => {
    // Inside the repository, so the copy finds react and the workspace packages in node_modules.
    root = mkdtempSync(join(here, ".tmp-reset-"));
    for (const p of ["index.html", ".gitignore", "playground.ts", "scripts", "src"])
      cpSync(join(example, p), join(root, p), { recursive: true });
    const port = await freePort();
    url = `http://127.0.0.1:${port}`;
    writeFileSync(join(root, "vite.config.ts"), config(port, scriptFile(), eventsFile()));
    writeFileSync(join(root, ".gitignore"), `${readFileSync(join(root, ".gitignore"), "utf8")}.vite/\n`);
    script({ steps: [] });
    writeFileSync(eventsFile(), "");
    git(root, "init", "-q");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "pristine");

    server = await createServer({ root, configFile: join(root, "vite.config.ts") });
    await server.listen();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await page.goto(`${url}/#/customers/new`);
    await h1("New customer");
    await page.locator(HOST).waitFor({ state: "attached" });
  });
  afterAll(async () => {
    await browser?.close();
    await server?.close();
    for (const f of [root, scriptFile(), eventsFile()]) if (f) rmSync(f, { recursive: true, force: true });
  });

  it("keeps a take, then puts the files and the thread back to HEAD", async () => {
    // Take 1 changes a file and adds one; keep it, so both reach the disk.
    script({
      steps: [
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
        { tool: "src_write", input: { path: NEW_FILE, content: "export const Welcome = () => null;\n" } },
      ],
    });
    await route(page, "POST", "ask", { message: "Make the heading clearer", context });
    await idle();
    const take1 = (await state()).takes[0]!.id;
    await route(page, "POST", "keep", { take: take1 });
    await expect.poll(() => disk(FILE)).toContain("<h1>Add a customer</h1>");
    expect(existsSync(join(root, NEW_FILE))).toBe(true);
    await h1("Add a customer");

    // Take 2 stays shown and not kept: the page serves it, the disk does not have it.
    script({
      steps: [{ tool: "src_edit", input: { path: FILE, old: "<h1>Add a customer</h1>", new: "<h1>Stale take</h1>" } }],
    });
    await route(page, "POST", "ask", { message: "Try another heading", context });
    await idle();
    await h1("Stale take");
    const before = await state();
    expect(before.takes.map((t) => t.state)).toEqual(["kept", "open"]);
    expect(before.shown).not.toBe("");
    expect(readFileSync(join(root, ".onsite", "log.jsonl"), "utf8")).toContain("Stale take");

    // Reset from the sidebar. Vite reloads the page when the restarted server answers.
    await page.locator(".sidebar").getByRole("button", { name: "Reset playground" }).click();
    await page.getByRole("dialog", { name: "Reset the playground?" }).waitFor();
    expect(await page.getByRole("dialog").textContent()).toContain("discards every kept change");
    const reloaded = page.waitForEvent("load", { timeout: 20_000 });
    await page.locator("[data-reset-confirm]").click();
    await reloaded;

    // The page shows the pristine app: no kept take, and no stale shown take.
    await h1("New customer");
    await page.locator(HOST).waitFor({ state: "attached", timeout: 15_000 });

    // The files are back to HEAD.
    expect(disk(FILE)).toBe(head(FILE));
    expect(existsSync(join(root, NEW_FILE))).toBe(false);
    expect(git(root, "status", "--porcelain", "--", "src")).toBe("");

    // The thread is empty: the new core started from an empty log.
    const after = await state();
    expect(after.takes).toEqual([]);
    expect(after.entries).toEqual([]);
    expect(after.shown).toBe("");
    const log = existsSync(join(root, ".onsite", "log.jsonl"))
      ? readFileSync(join(root, ".onsite", "log.jsonl"), "utf8")
      : "";
    expect(log).not.toContain("Stale take");

    // The old core closed before the new one opened the log.
    expect(readFileSync(eventsFile(), "utf8").trim().split("\n")).toEqual(["open 1", "close 1", "open 2"]);
  });
});
