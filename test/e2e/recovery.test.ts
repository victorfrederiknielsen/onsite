// Crash recovery in a real Chrome, through the real overlay: the dev server
// runs in its own process (serve.ts). The test kills it with SIGKILL in the
// middle of a run and in the middle of a keep, starts it again on the same
// folder and port, and checks what the page and the disk show.

import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Script } from "@onsite/agent";
import { STOPPED_REASON, type ThreadState } from "@onsite/core";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chrome, clickLabel, copyApp, HOST, launch, route } from "./harness.ts";

const here = dirname(fileURLToPath(import.meta.url));
const FILE = "src/pages/Customers.tsx";

/** A free TCP port on 127.0.0.1. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });
}

describe.skipIf(!chrome)("crash recovery (real Chrome, a dev server in its own process)", () => {
  let root = "";
  let port = 0;
  let url = "";
  let child: ChildProcess | null = null;
  let browser: Browser;
  let page: Page;
  const scriptFile = () => join(root, "..", `${root.split("/").pop()}.script.json`);
  const hangFile = () => join(root, "..", `${root.split("/").pop()}.hang`);
  const disk = () => readFileSync(join(root, FILE), "utf8");
  const o = (sel: string) => page.locator(`${HOST} ${sel}`);
  const h1 = (text: string) =>
    page.waitForFunction((t) => document.querySelector("h1")?.textContent === t, text, { timeout: 15_000 });
  const state = () => route<ThreadState>(page, "GET", "state");

  const script = (s: Script) => writeFileSync(scriptFile(), JSON.stringify(s));

  /** Starts the dev server in its own process and waits until it listens. */
  const start = (env: Record<string, string> = {}) =>
    new Promise<void>((resolve, reject) => {
      const c = spawn(process.execPath, [join(here, "serve.ts"), root, String(port)], {
        env: { ...process.env, ONSITE_E2E_SCRIPT: scriptFile(), ...env },
        stdio: ["ignore", "pipe", "pipe"],
      });
      child = c;
      let err = "";
      const timer = setTimeout(() => reject(new Error(`the dev server did not start: ${err}`)), 20_000);
      c.stderr?.on("data", (b: Buffer) => {
        err += b.toString();
      });
      c.stdout?.on("data", (b: Buffer) => {
        if (b.toString().includes("ready")) {
          clearTimeout(timer);
          resolve();
        }
      });
      c.once("exit", (code) => {
        clearTimeout(timer);
        if (child === c) child = null;
        if (code !== null && code !== 0) reject(new Error(`the dev server exited with ${code}: ${err}`));
      });
    });

  /** Kills the dev server at once, as a crash does. */
  const kill = async () => {
    const c = child;
    if (!c) return;
    const gone = new Promise((r) => c.once("exit", r));
    c.kill("SIGKILL");
    await gone;
  };

  beforeAll(async () => {
    root = copyApp();
    port = await freePort();
    url = `http://127.0.0.1:${port}`;
    script({ steps: [] });
    await start();
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await page.goto(`${url}/#/customers/new`);
    await o("[data-dock]").waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await kill();
    for (const f of [root, scriptFile(), hangFile()]) if (f) rmSync(f, { recursive: true, force: true });
  });

  it("keeps the writes of a run that a crash cut short, and fails the run", async () => {
    script({
      steps: [
        { text: "Working." },
        { tool: "src_edit", input: { path: FILE, old: "<h1>New customer</h1>", new: "<h1>Add a customer</h1>" } },
        { wait: 60_000 },
      ],
    });
    await page.click("h1", { modifiers: ["Alt"] });
    await o("textarea").fill("Make the heading clearer");
    await o("[data-send]").click();
    await h1("Add a customer");
    expect((await state()).running.length).not.toBe(0);

    await kill();
    await start();
    // Vite's client sees the server come back and reloads the page.
    await page.waitForLoadState("load");
    await page.locator(HOST).waitFor({ state: "attached", timeout: 15_000 });
    await h1("Add a customer");
    const s = await state();
    expect(s.running.length).toBe(0);
    expect(s.takes.map((t) => [t.no, t.state])).toEqual([[1, "open"]]);
    expect(s.shown).toBe(s.takes[0]?.id);
    expect(s.entries.some((e) => e.text === STOPPED_REASON)).toBe(true);
    expect(disk()).toContain("<h1>New customer</h1>");
    // The overlay shows the failed run in its thread.
    if (!(await o("[data-panel]").count())) await o("[data-dock]").click();
    await expect.poll(() => o("[role=log]").textContent(), { timeout: 5000 }).toContain(STOPPED_REASON);
  });

  it("finishes a keep that a crash cut short when the dev server starts again", async () => {
    await kill();
    await start({ ONSITE_E2E_HANG_KEEP: hangFile() });
    await page.waitForLoadState("load");
    await page.locator(HOST).waitFor({ state: "attached", timeout: 15_000 });
    await h1("Add a customer");
    // The ask's label opens its chat, whose take bar keeps the take.
    if (!(await o("[data-takebar]").count())) await clickLabel(o(".flabel"));
    await o("[data-takebar]").getByRole("button", { name: "Keep take 1", exact: true }).click();
    await expect.poll(() => existsSync(hangFile()), { timeout: 10_000 }).toBe(true);
    // The core logged the keep, but wrote no file yet.
    expect(disk()).toContain("<h1>New customer</h1>");
    const log = readFileSync(join(root, ".onsite", "log.jsonl"), "utf8");
    expect(log).toContain('"type":"changing"');

    await kill();
    await start();
    expect(disk()).toContain("<h1>Add a customer</h1>");
    await page.waitForLoadState("load");
    await page.locator(HOST).waitFor({ state: "attached", timeout: 15_000 });
    await h1("Add a customer");
    const s = await state();
    expect(s.takes.map((t) => [t.no, t.state])).toEqual([[1, "kept"]]);
    expect(s.shown).toBe("");
    expect(s.entries.at(-1)?.kind).toBe("keep");
  });
});
