// The e2e harness: a copy of the example app in a temporary folder, a real
// Vite dev server with the Onsite plugin and the React plugin, the real
// core with the fake agent, and a real Chrome through playwright-core.
// Offline: nothing leaves this machine.

import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import { createCore, type FrameLabels, type OnsiteCore, type Prefs } from "@onsite/core";
import { createPlugin } from "@useonsite/vite/internal";
import react from "@vitejs/plugin-react";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { findChrome } from "./chrome.ts";

const here = dirname(fileURLToPath(import.meta.url));
const example = join(here, "..", "..", "examples", "react-app");

/** The Chrome to run, or null: the tests skip without it. */
export const chrome = findChrome();

/** The overlay's host element. Playwright's CSS selectors reach into its open shadow root. */
export const HOST = "onsite-overlay[data-onsite-overlay]";

export interface App {
  root: string;
  url: string;
  core: OnsiteCore;
  server: ViteDevServer;
  /** Sets the fake agent's script for the next ask. */
  script(s: Script): void;
  /** The fake agent: a test opens the gates of its script. */
  agent: FakeAgent;
  close(): Promise<void>;
}

/** Starts the example app, copied into a temporary folder so a keep never writes the real one. */
/** Copies the example app into a new temporary folder and returns it. */
export function copyApp(): string {
  // Inside the repository, so the copy finds react in the workspace's node_modules.
  const root = mkdtempSync(join(here, ".tmp-app-"));
  cpSync(join(example, "index.html"), join(root, "index.html"));
  cpSync(join(example, "src"), join(root, "src"), { recursive: true });
  cpSync(join(example, ".gitignore"), join(root, ".gitignore"));
  return root;
}

export async function startApp(
  opts: {
    https?: boolean;
    plugins?: unknown[];
    prepare?: (root: string) => void;
    runsAtOnce?: number;
    looks?: boolean;
    /** When a frame's label shows. Unset: On hover, the default. */
    frameLabels?: FrameLabels;
  } = {},
): Promise<App> {
  const root = copyApp();
  // Changes the copy before the server starts, such as to add a package to its node_modules.
  opts.prepare?.(root);
  // A test of the queue lets one run work at a time.
  if (opts.runsAtOnce !== undefined) {
    mkdirSync(join(root, ".onsite"), { recursive: true });
    writeFileSync(join(root, ".onsite", "prefs.json"), JSON.stringify({ scheme: "auto", runsAtOnce: opts.runsAtOnce }));
  }
  let next: Script = { steps: [] };
  const agent = new FakeAgent(() => next);
  // With looks, the core asks the open pages for pictures, as the plugin's own core does.
  let live: ViteDevServer | undefined;
  const pages = () => live?.ws.clients.size ?? 0;
  const core = await createCore({ root, agent, makeTools: createTools, ...(opts.looks ? { pages } : {}) });
  if (opts.frameLabels) await core.setPrefs({ frameLabels: opts.frameLabels } as Prefs);
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    cacheDir: join(root, ".vite"),
    plugins: [createPlugin({}, { core: () => core }), react(), ...(opts.plugins ?? [])] as never,
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  live = server;
  await server.listen();
  const port = (server.httpServer!.address() as AddressInfo).port;
  return {
    root,
    url: `${opts.https ? "https" : "http"}://127.0.0.1:${port}`,
    core,
    server,
    script: (s) => {
      next = s;
    },
    agent,
    async close() {
      await server.close();
      rmSync(root, { recursive: true, force: true });
    },
  };
}

/** Launches the system Chrome, headless. */
export function launch(): Promise<Browser> {
  return chromium.launch({
    executablePath: chrome!,
    headless: true,
    args: ["--no-first-run", "--no-default-browser-check", "--ignore-certificate-errors"],
  });
}

/**
 * Waits until an overlay part has played its entrance. Playwright clicks a
 * part that moves only after it rests, and while it waits it calls
 * `scrollIntoView` on it. A part in page space then scrolls the
 * page. So click in the quick chat, a bar or a card after this.
 */
export async function settled(part: Locator): Promise<void> {
  await part.evaluate((el) =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

/**
 * Clicks a frame's label. By default a label shows only while the pointer
 * is on its frame or on the label, and until then it takes no clicks. So
 * the pointer goes onto the label first, as a person's would.
 */
export async function clickLabel(label: Locator): Promise<void> {
  await label.hover({ force: true });
  await label.click();
}

/**
 * Records, in the page, every attribute change on <html>, <body> and the
 * app's elements (under #root), and every Onsite event from Vite's
 * WebSocket, through a hot context as the overlay gets them.
 */
export async function watchPage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __changed: string[]; __events: Array<{ event: string; data: unknown }> };
    w.__changed = [];
    w.__events = [];
    new MutationObserver((ms) => {
      for (const m of ms) {
        const el = m.target as Element;
        if (el === document.documentElement || el === document.body || el.closest?.("#root"))
          w.__changed.push(`${m.attributeName} on ${el.nodeName}`);
      }
    }).observe(document, { attributes: true, subtree: true });
  });
}

/** Subscribes the page to Onsite's WebSocket events; call after the page loaded. */
export async function listen(page: Page): Promise<void> {
  // A string, so the test runner does not rewrite the dynamic import.
  await page.evaluate(`(async () => {
    const client = await import("/@vite/client");
    const hot = client.createHotContext("/__onsite/e2e");
    for (const event of ["onsite:state", "onsite:text", "onsite:flash", "vite:afterUpdate"]) {
      hot.on(event, (data) => window.__events.push({ event, data }));
    }
  })()`);
}

/** The Onsite events that the page got, by name. */
export function events<T = unknown>(page: Page, event: string): Promise<T[]> {
  return page.evaluate(
    (e) =>
      (window as unknown as { __events: Array<{ event: string; data: unknown }> }).__events
        .filter((x) => x.event === e)
        .map((x) => x.data),
    event,
  ) as Promise<T[]>;
}

/** Calls a route from the page, as the overlay does: same-origin, JSON. */
export function route<T = unknown>(page: Page, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ([m, p, b]) => {
      const res = await fetch(`/__onsite/${p}`, {
        method: m as string,
        headers: { "Content-Type": "application/json" },
        body: m === "POST" ? JSON.stringify(b ?? {}) : null,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(json)}`);
      return json;
    },
    [method, path, body] as const,
  ) as Promise<T>;
}

/** A page context for an ask, as the overlay would send it. */
export const context = {
  selection: [],
  page: {
    route: "/",
    title: "Ledgerly",
    viewport: { w: 1200, h: 800 },
    scheme: "light" as const,
    outline: "",
    text: "",
    cut: false,
  },
};
