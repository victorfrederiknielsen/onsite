// Looks through the plugin, in a real Vite dev server of each supported
// version: the core asks for a look, the plugin sends `onsite:look` over
// Vite's WebSocket, the page answers with `POST look`, and the plugin serves
// the saved pictures. A WebSocket client stands in for the page. Offline.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import type { LookEvent, OnsiteCore, PageContext } from "@onsite/core";
import { createCore } from "@onsite/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPlugin } from "./plugin.ts";
import { versions } from "./versions.ts";

const here = dirname(fileURLToPath(import.meta.url));
const VERSIONS = await versions();

const files: Record<string, string> = {
  "index.html":
    '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  "src/main.tsx":
    'import { createRoot } from "react-dom/client";\ncreateRoot(document.getElementById("root")!).render(<h1>Hi</h1>);\n',
};

const context: PageContext = {
  selection: [{ src: "src/main.tsx:2:61" }],
  page: { route: "/", title: "t", viewport: { w: 1, h: 1 }, scheme: "light", outline: "", text: "", cut: false },
};

/** The bytes of a small JPEG header of w × h pixels: the core reads the size and never decodes it. */
function jpeg(w: number, h: number): Buffer {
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
const image = (w: number, h: number) => ({ data: `data:image/jpeg;base64,${jpeg(w, h).toString("base64")}`, w, h });

const until = async (what: string, f: () => boolean, ms = 5000) => {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe.each(VERSIONS)("looks through the plugin in a real Vite $name dev server", (v) => {
  let root = "";
  let core: OnsiteCore;
  let agent: FakeAgent;
  let server: Awaited<ReturnType<typeof v.createServer>>;
  let app = "";
  let ws: WebSocket;
  let pages: (() => number) | undefined;
  const looks: LookEvent[] = [];
  const next: Script = { steps: [{ tool: "page_look", input: {} }] };

  beforeAll(async () => {
    root = mkdtempSync(join(here, "..", `.test-look-${v.name}-`));
    for (const [p, c] of Object.entries(files)) {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), c);
    }
    agent = new FakeAgent(() => next);
    server = await v.createServer({
      root,
      configFile: false,
      logLevel: "silent",
      cacheDir: join(root, ".vite"),
      optimizeDeps: { noDiscovery: true, include: [] },
      plugins: [
        createPlugin(
          {},
          {
            // The core counts the pages as the plugin gives them, as the real one does.
            core: async (input) => {
              pages = input.pages;
              core = await createCore({
                root,
                agent,
                makeTools: createTools,
                home: join(root, "home"),
                ...(input.pages ? { pages: input.pages } : {}),
              });
              return core;
            },
          },
        ),
        v.react(),
      ] as never,
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    await server.listen();
    const port = (server.httpServer!.address() as AddressInfo).port;
    app = `http://127.0.0.1:${port}`;
    await until("the core", () => core !== undefined);
    expect(pages?.()).toBe(0);
    const token = (server.config as { webSocketToken?: string }).webSocketToken ?? "";
    ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${token}`, "vite-hmr");
    ws.onmessage = (m) => {
      const msg = JSON.parse(String(m.data)) as { type: string; event?: string; data?: unknown };
      if (msg.type === "custom" && msg.event === "onsite:look") looks.push(msg.data as LookEvent);
    };
    await until("the WebSocket", () => pages?.() === 1);
  });

  afterAll(async () => {
    ws?.close();
    await server?.close();
    rmSync(root, { recursive: true, force: true });
  });

  const post = (route: string, body: unknown, headers: Record<string, string> = { Origin: app }) =>
    fetch(`${app}/__onsite/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  it("asks the page over the WebSocket, takes the first answer, and serves the saved pictures", async () => {
    const res = await post("ask", { message: "Look", context });
    expect(res.status).toBe(200);
    // The start look, then the agent's page_look.
    for (const n of [1, 2]) {
      await until(`look ${n}`, () => looks.length >= n);
      const e = looks[n - 1]!;
      expect(e.stamps).toEqual(["src/main.tsx:2:61"]);
      const answer = await post("look", {
        id: e.id,
        page: image(1280, 800),
        elements: [{ ...image(300, 60), stamp: "src/main.tsx:2:61" }],
        viewport: { w: 1280, h: 800 },
      });
      expect(answer.status).toBe(200);
      expect(await answer.json()).toEqual({});
      // A second tab is too late.
      const late = await post("look", { id: e.id, page: image(1, 1) });
      expect(late.status).toBe(404);
    }
    await until("the run", () => core.state().running.length === 0);
    expect(agent.calls.at(-1)!.ask.look!.images).toHaveLength(2);
    expect(agent.calls.at(-1)!.results[0]!.result.images).toHaveLength(2);

    const steps = core.state().entries[0]!.steps!;
    expect(steps.map((s) => s.tool)).toEqual(["page_look", "page_look"]);
    const file = steps[1]!.shots![0]!.file;
    const got = await fetch(`${app}/__onsite/looks/${file}`);
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/jpeg");
    expect(Buffer.from(await got.arrayBuffer())).toEqual(jpeg(1280, 800));
    expect(readFileSync(join(root, ".onsite", "looks", file))).toEqual(jpeg(1280, 800));

    // The same checks as every route: another site may not read a picture.
    expect((await fetch(`${app}/__onsite/looks/${file}`, { headers: { "Sec-Fetch-Site": "cross-site" } })).status).toBe(
      403,
    );
    expect((await fetch(`${app}/__onsite/looks/${file}`, { headers: { Origin: "http://evil.test" } })).status).toBe(
      403,
    );
    expect((await fetch(`${app}/__onsite/looks/l00000000-page.jpg`)).status).toBe(404);
    expect((await fetch(`${app}/__onsite/looks/..%2Flog.jsonl`)).status).toBe(404);
    expect((await fetch(`${app}/__onsite/looks/${file}`, { method: "POST", headers: { Origin: app } })).status).toBe(
      404,
    );
  });

  it("takes a look's larger body, and still refuses a large body on other routes", async () => {
    const big = JSON.stringify({
      id: "l00000000",
      page: { data: `data:image/jpeg;base64,${"A".repeat(2 << 20)}`, w: 1, h: 1 },
    });
    // The body passes the size check; no look waits with that id.
    expect((await post("look", big)).status).toBe(404);
    expect((await post("ask", big)).status).toBe(413);
    // A look's answer must come from the page's own origin.
    expect((await post("look", { id: "l00000000" }, {})).status).toBe(403);
  });
});
