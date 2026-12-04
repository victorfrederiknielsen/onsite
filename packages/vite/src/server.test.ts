// The plugin in a real Vite dev server, with the React plugin and the
// stand-in core, against each supported Vite: 6 and the latest. A WebSocket
// client listens as the page would. Offline: nothing leaves this machine.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import type { FlashEvent, OnsiteCore, PageContext, ThreadState } from "@onsite/core";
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
    'import { createRoot } from "react-dom/client";\nimport { App } from "./App";\nimport "./styles.css";\ncreateRoot(document.getElementById("root")!).render(<App />);\n',
  "src/App.tsx":
    'import { Card } from "./Card";\nimport { Other } from "./Other";\nexport function App() {\n  return <main><Card /><Other /></main>;\n}\n',
  "src/Card.tsx": 'export function Card() {\n  return <div className="card">Card</div>;\n}\n',
  "src/Other.tsx": "export function Other() {\n  return <p>Other</p>;\n}\n",
  "src/styles.css": ".card { color: black; }\n",
};

const takeOne: Script = {
  steps: [
    { tool: "src_edit", input: { path: "src/Card.tsx", old: '"card">Card', new: '"card big">Card, take one' } },
    { tool: "src_edit", input: { path: "src/styles.css", old: "black", new: "red" } },
  ],
};

const context: PageContext = {
  selection: [],
  page: { route: "/", title: "t", viewport: { w: 1, h: 1 }, scheme: "light", outline: "", text: "", cut: false },
};

/** Every file under dir, with its contents. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (e.isFile()) out[join(e.parentPath, e.name)] = readFileSync(join(e.parentPath, e.name), "utf8");
  }
  return out;
}

const until = async (what: string, f: () => boolean, ms = 5000) => {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
};

interface Msg {
  type: string;
  event?: string;
  data?: unknown;
  updates?: Array<{ path: string; type: string; timestamp?: number }>;
}

describe.each(VERSIONS)("the plugin in a real Vite $name dev server", (v) => {
  let root = "";
  let core: OnsiteCore;
  let server: Awaited<ReturnType<typeof v.createServer>>;
  let app = "";
  let ws: WebSocket;
  const msgs: Msg[] = [];
  /** The script of the next ask. */
  let next: Script = takeOne;
  /** Scripts by the ask's message, before `next`: the agent reads its script when a run starts. */
  const byMessage: Record<string, Script> = {};
  let take1 = "";

  /** The transform that the test holds now: it read a file's old code and waits for `release`. */
  let held: { file: string; started: () => void; release: Promise<void> } | null = null;
  /** A plugin that holds the next transform of one file, after the plugins before it. */
  const holder = {
    name: "test-hold",
    async transform(_code: string, id: string) {
      const h = held;
      if (!h || !id.replace(/[?#].*$/, "").endsWith(h.file)) return null;
      held = null;
      h.started();
      await h.release;
      return null;
    },
  };
  /** Holds the next transform of a file (root-relative). The test lets it go on with `release`. */
  const holdNext = (file: string) => {
    let started = () => {};
    let release = () => {};
    const reached = new Promise<void>((ok) => {
      started = ok;
    });
    held = {
      file: `/${file}`,
      started,
      release: new Promise<void>((ok) => {
        release = ok;
      }),
    };
    return { started: reached, release };
  };

  beforeAll(async () => {
    // Inside this package, so the app finds react in the workspace's node_modules.
    root = mkdtempSync(join(here, "..", `.test-app-${v.name}-`));
    for (const [p, c] of Object.entries(files)) {
      mkdirSync(dirname(join(root, p)), { recursive: true });
      writeFileSync(join(root, p), c);
    }
    core = await createCore({
      root,
      agent: new FakeAgent((ask) => byMessage[ask.message] ?? next),
      makeTools: createTools,
      version: "9.9.9",
      model: "claude-plugin",
      // Never the developer's real ~/.claude/skills.
      home: join(root, "home"),
    });
    // A take shows before the dev server starts, as after a restart.
    const { run } = await core.ask({ message: "Make the card big", context });
    await until("the first run", () => core.state().running.length === 0);
    take1 = `${run}-1`;
    expect(core.state().shown).toBe(take1);

    server = await v.createServer({
      root,
      configFile: false,
      logLevel: "silent",
      cacheDir: join(root, ".vite"),
      optimizeDeps: { noDiscovery: true, include: [] },
      // No page fetches the updates here, except where a test does so with `code`.
      plugins: [createPlugin({}, { core: () => core, fetchStart: 50 }), v.react(), holder] as never,
      server: { host: "127.0.0.1", port: 0, strictPort: false, watch: { ignored: ["**/ignored-by-app/**"] } },
    });
    await server.listen();
    const port = (server.httpServer!.address() as AddressInfo).port;
    app = `http://127.0.0.1:${port}`;
    const token = (server.config as { webSocketToken?: string }).webSocketToken ?? "";
    ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${token}`, "vite-hmr");
    ws.onmessage = (m) => msgs.push(JSON.parse(String(m.data)) as Msg);
    await until("the WebSocket", () => msgs.some((m) => m.type === "connected"));
  });

  afterAll(async () => {
    ws?.close();
    await server?.close();
    rmSync(root, { recursive: true, force: true });
  });

  const env = () => server.environments.client;
  const code = async (url: string) => (await env().transformRequest(url))?.code ?? "";
  const post = async (route: string, body: unknown, headers: Record<string, string> = { Origin: app }) =>
    fetch(`${app}/__onsite/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const ok = async <T>(r: Promise<Response>): Promise<T> => {
    const res = await r;
    const text = await res.text();
    expect(res.status, text).toBe(200);
    return JSON.parse(text) as T;
  };
  const hmr = () => msgs.filter((m) => m.type === "update" || m.type === "full-reload");
  const paths = () =>
    hmr()
      .flatMap((m) => (m.updates ?? []).map((u) => u.path))
      .sort();
  const custom = (event: string) => msgs.filter((m) => m.type === "custom" && m.event === event);

  it("serves the take that shows when the dev server starts, stamped", async () => {
    const html = await (await fetch(`${app}/`)).text();
    expect(html).toContain('src="/__onsite/overlay.js"');
    for (const m of ["/src/main.tsx", "/src/App.tsx", "/src/Card.tsx", "/src/Other.tsx", "/src/styles.css"]) {
      await env().transformRequest(m);
    }
    const card = await code("/src/Card.tsx");
    expect(card).toContain("Card, take one");
    expect(card).toContain("data-onsite-src");
    expect(card).toContain("src/Card.tsx:2:10");
    // The right Vite runs, and the React plugin gave the module Fast Refresh.
    if (v.name === "6") expect(v.version).toMatch(/^6\./);
    expect(card).toContain("$RefreshReg$");
  });

  it("keeps the app's own watcher ignores and adds Onsite's", () => {
    const ignored = server.config.server.watch?.ignored as string[];
    expect(ignored).toContain("**/ignored-by-app/**");
    expect(ignored).toContain("**/*.onsite-tmp-*");
    expect(ignored).toContain("**/.onsite/**");
  });

  it("switches two files in one update and no full reload, and writes no file", async () => {
    const before = snapshot(join(root, "src"));
    msgs.length = 0;
    const out = await ok<{ take: string; files: string[] }>(post("show", { take: "" }));
    expect(out).toEqual({ take: "", showing: [], files: ["src/Card.tsx", "src/styles.css"] });
    await until("the update", () => hmr().length > 0);
    expect(paths()).toEqual(["/src/Card.tsx", "/src/styles.css"]);
    expect(hmr()).toHaveLength(1);
    expect(hmr()[0]?.type).toBe("update");
    expect(await code("/src/Card.tsx")).not.toContain("take one");

    msgs.length = 0;
    await ok(post("show", { take: take1 }));
    await until("the update", () => hmr().length > 0);
    expect(paths()).toEqual(["/src/Card.tsx", "/src/styles.css"]);
    expect(hmr()).toHaveLength(1);
    expect(hmr()[0]?.type).toBe("update");
    expect(await code("/src/Card.tsx")).toContain("take one");
    expect(snapshot(join(root, "src"))).toEqual(before);
    // The state streams over the WebSocket.
    expect(custom("onsite:state").length).toBeGreaterThan(0);
  });

  it("answers the Alt view, counting only a take's own changes", async () => {
    const marks = await ok<{ shown: string; groups: unknown[] }>(fetch(`${app}/__onsite/marks`));
    expect(marks).toEqual({
      shown: take1,
      groups: [{ takes: [take1], stamps: ["src/Card.tsx:2:10"], selectors: [".card"] }],
    });
  });

  it("lands a write of the shown take by HMR, then sends onsite:flash with its marks", async () => {
    msgs.length = 0;
    next = {
      steps: [
        { tool: "src_edit", input: { path: "src/Card.tsx", old: "Card, take one", new: "Card, take two" } },
        { wait: 50 },
        {
          tool: "src_edit",
          input: { path: "src/Card.tsx", old: "  return", new: "  const n = 2;\n  return" },
        },
        {
          tool: "src_write",
          input: { path: "src/Note.tsx", content: "export const Note = () => <aside>Note</aside>;\n" },
        },
        {
          tool: "src_edit",
          input: {
            path: "src/App.tsx",
            old: 'import { Other } from "./Other";',
            new: 'import { Other } from "./Other";\nimport { Note } from "./Note";',
          },
        },
        { tool: "src_edit", input: { path: "src/App.tsx", old: "<Other /></main>", new: "<Other /><Note /></main>" } },
      ],
    };
    const { run } = await ok<{ run: string }>(post("ask", { message: "Refine", context }));
    await until("the run", () => core.state().running.length === 0);
    const take2 = `${run}-1`;
    expect(core.state().shown).toBe(take2);
    await until("the flashes", () => custom("onsite:flash").length >= 2);

    const flashes = custom("onsite:flash").map((m) => m.data as FlashEvent);
    // The first write shows the take (one round), then flashes; the marks are on the content just written.
    expect(flashes[0]).toEqual({
      take: take2,
      path: "src/Card.tsx",
      from: 2,
      to: 2,
      marks: { stamps: ["src/Card.tsx:2:10"], selectors: [] },
    });
    // The second write added a line of logic above the element; its marks were taken before a later write.
    expect(flashes[1]).toMatchObject({
      path: "src/Card.tsx",
      from: 2,
      to: 2,
      marks: { stamps: ["src/Card.tsx:3:10"] },
    });
    // Each flash comes after an update for its file.
    const firstFlash = msgs.findIndex((m) => m.event === "onsite:flash");
    expect(msgs.slice(0, firstFlash).some((m) => m.type === "update")).toBe(true);
    expect(hmr().every((m) => m.type === "update")).toBe(true);

    // A file that only the take adds resolves and loads.
    await env().transformRequest("/src/App.tsx");
    expect(await code("/src/App.tsx")).toContain("/src/Note.tsx");
    expect(await code("/src/Note.tsx")).toContain("data-onsite-src");
    const page = await fetch(`${app}/src/Note.tsx`);
    expect(page.status).toBe(200);

    // The Alt view: the refining take counts only its own changes. Both
    // takes changed the card; only take 1 changed the style rule, which
    // take 2 carries from its base.
    type Group = { takes: string[]; stamps: string[]; selectors: string[] };
    const marks = await ok<{ groups: Group[] }>(fetch(`${app}/__onsite/marks`));
    const of = (pick: (g: Group) => boolean) => marks.groups.find(pick)?.takes;
    expect(of((g) => g.selectors.includes(".card"))).toEqual([take1]);
    expect(of((g) => g.stamps.includes("src/Card.tsx:3:10"))).toEqual([take1, take2]);
    expect(of((g) => g.stamps.some((s) => s.startsWith("src/App.tsx:")))).toEqual([take2]);
  });

  it("keeps the shown take as a normal update from the disk, with no switch round", async () => {
    const take2 = core.state().shown;
    msgs.length = 0;
    await ok(post("keep", { take: take2 }));
    expect(readFileSync(join(root, "src/Card.tsx"), "utf8")).toContain("take two");
    await until("the watcher's update", () => paths().includes("/src/Card.tsx"), 8000);
    expect(hmr().every((m) => m.type === "update")).toBe(true);
    expect(await code("/src/Card.tsx")).toContain("take two");
    // No temporary file is left, and none reached the watcher as a module.
    expect(readdirSync(join(root, "src")).filter((f) => f.includes(".onsite-tmp-"))).toEqual([]);
  });

  it("sends the files of an undo, and of a keep, in one update each", async () => {
    const take2 = core.state().takes.find((t) => t.state === "kept")!.id;
    const keep = core.state().entries.findLast((e) => e.kind === "keep")!.id;
    // The kept take wrote four files: the card, the style, the app and the new note.
    const files = ["/src/App.tsx", "/src/Card.tsx", "/src/styles.css"];
    const oneRound = async (what: string) => {
      await until(what, () => hmr().length > 0, 8000);
      // Let a second update show up, if one came.
      await new Promise((r) => setTimeout(r, 500));
      expect(hmr(), JSON.stringify(hmr())).toHaveLength(1);
      expect(hmr()[0]?.type).toBe("update");
      expect(paths()).toEqual(expect.arrayContaining(files));
    };

    msgs.length = 0;
    await ok(post("undo", { change: keep }));
    await oneRound("the undo's update");
    expect(await code("/src/Card.tsx")).not.toContain("take");
    expect(await code("/src/styles.css")).toContain("black");

    // Keep it again, so the tests after this one find the same state.
    msgs.length = 0;
    await ok(post("keep", { take: take2 }));
    await oneRound("the keep's update");
    expect(await code("/src/Card.tsx")).toContain("take two");
  });

  it("answers the routes as the contract says", async () => {
    const state = await ok<ThreadState>(fetch(`${app}/__onsite/state`));
    expect(state.shown).toBe("");
    expect(state.takes.length).toBe(2);
    expect(await ok(fetch(`${app}/__onsite/prefs`))).toEqual({ scheme: "auto" });
    expect(await ok(post("prefs", { scheme: "dark" }))).toEqual({ scheme: "dark" });
    const changes = await ok<{ groups: unknown[] }>(fetch(`${app}/__onsite/changes`));
    expect(Array.isArray(changes.groups)).toBe(true);
    const { id } = await ok<{ id: string }>(post("comment", { text: "Too loud", stamp: { src: "src/Card.tsx:2:10" } }));
    expect(await ok(post("resolve", { id, resolved: true }))).toEqual({});
    const exp = await ok<{ markdown: string; filename: string }>(post("export", { takes: [take1] }));
    expect(exp.filename).toMatch(/^onsite-export-.*\.md$/);
    const d = await ok<{ diff: string }>(
      fetch(`${app}/__onsite/diff?take=${encodeURIComponent(take1)}&path=${encodeURIComponent("src/Card.tsx")}`),
    );
    expect(d.diff).toContain("+++ b/src/Card.tsx");

    // Errors are ErrorBody with the OnsiteError's status.
    const unknown = await post("show", { take: "nope" });
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: { code: "not_found", message: expect.any(String) } });
    const notOpen = await post("show", { take: take1 });
    expect(notOpen.status).toBe(409);
    expect(((await notOpen.json()) as { error: { code: string } }).error.code).toBe("not_open");
    const badBody = await post("ask", { message: 3 });
    expect(badBody.status).toBe(400);
    expect(((await badBody.json()) as { error: { code: string } }).error.code).toBe("bad_request");
    const none = await fetch(`${app}/__onsite/nothing`);
    expect(none.status).toBe(404);
    expect(((await none.json()) as { error: { code: string } }).error.code).toBe("not_found");

    // A foreign origin and a POST without Origin are refused.
    const foreign = await post("show", { take: "" }, { Origin: "http://evil.example" });
    expect(foreign.status).toBe(403);
    expect(((await foreign.json()) as { error: { code: string } }).error.code).toBe("bad_origin");
    expect((await post("show", { take: "" }, {})).status).toBe(403);
    const crossSite = await fetch(`${app}/__onsite/state`, { headers: { "Sec-Fetch-Site": "cross-site" } });
    expect(crossSite.status).toBe(403);
  });

  it("answers the settings routes: info, skills, presets and partial prefs", async () => {
    // The app sits inside this repository, so skills of the repository's own
    // .claude/skills may show too: the checks look for the app's skills only.
    mkdirSync(join(root, ".claude/skills/design"), { recursive: true });
    writeFileSync(
      join(root, ".claude/skills/design/SKILL.md"),
      "---\nname: route-design\ndescription: The house tokens.\n---\n",
    );
    mkdirSync(join(root, "home/.claude/skills/bold"), { recursive: true });
    writeFileSync(join(root, "home/.claude/skills/bold/SKILL.md"), "---\nname: bold\ndescription: Loud.\n---\n");

    type Skill = { id: string; enabled: boolean; source: string; path: string };
    const skills = async () => (await ok<{ skills: Skill[] }>(fetch(`${app}/__onsite/skills`))).skills;
    const listed = await skills();
    expect(listed).toContainEqual(expect.objectContaining({ id: "project:route-design", enabled: true }));
    expect(listed).toContainEqual(
      expect.objectContaining({ id: "user:bold", enabled: false, path: "~/.claude/skills/bold" }),
    );

    // A partial save merges: scheme stays as an earlier test left it.
    const before = await ok<{ scheme: string }>(fetch(`${app}/__onsite/prefs`));
    const saved = await ok(post("prefs", { model: "claude-pref", takes: 2, skills: { "user:bold": true } }));
    expect(saved).toEqual({ scheme: before.scheme, model: "claude-pref", takes: 2, skills: { "user:bold": true } });
    expect((await skills()).find((s) => s.id === "user:bold")?.enabled).toBe(true);
    const badPrefs = await post("prefs", { takes: 9 });
    expect(badPrefs.status).toBe(400);
    expect(((await badPrefs.json()) as { error: { code: string } }).error.code).toBe("bad_request");

    expect(await ok(fetch(`${app}/__onsite/info`))).toEqual({
      version: "9.9.9",
      src: ["src"],
      model: "claude-pref",
      pluginModel: "claude-plugin",
    });

    type P = { id: string; name: string; source: string };
    const presets = async () => (await ok<{ presets: P[] }>(fetch(`${app}/__onsite/presets`))).presets;
    expect((await presets()).filter((p) => p.source === "builtin")).toHaveLength(6);
    const made = await ok<P>(post("preset", { name: "Mine", message: "Do it my way.", count: 2 }));
    expect(made).toMatchObject({ name: "Mine", message: "Do it my way.", count: 2, source: "project" });
    expect((await presets()).at(-1)).toEqual(made);
    expect(await ok(post("preset", { id: made.id, name: "Mine, renamed", message: "Do it." }))).toMatchObject({
      id: made.id,
      name: "Mine, renamed",
    });
    const builtin = await post("preset", { id: "builtin:simplify", name: "x", message: "y" });
    expect(builtin.status).toBe(400);
    expect((await post("preset", { name: 5, message: "y" })).status).toBe(400);
    expect(await ok(post("delete-preset", { id: made.id }))).toEqual({});
    const gone = await post("delete-preset", { id: made.id });
    expect(gone.status).toBe(404);
    expect(((await gone.json()) as { error: { code: string } }).error.code).toBe("not_found");
    expect((await post("delete-preset", {})).status).toBe(400);

    // The same origin check as every route.
    const foreign = await post("preset", { name: "x", message: "y" }, { Origin: "http://evil.example" });
    expect(foreign.status).toBe(403);
    const crossSite = await fetch(`${app}/__onsite/skills`, { headers: { "Sec-Fetch-Site": "cross-site" } });
    expect(crossSite.status).toBe(403);
  });

  it("shows the original in one round when a file of the shown take changes on disk", async () => {
    next = {
      steps: [
        { tool: "src_edit", input: { path: "src/Card.tsx", old: "Card, take two", new: "Card, take three" } },
        { tool: "src_edit", input: { path: "src/styles.css", old: "red", new: "blue" } },
      ],
    };
    msgs.length = 0;
    const { run } = await ok<{ run: string }>(post("ask", { message: "Again", context }));
    await until("the run", () => core.state().running.length === 0);
    const take3 = `${run}-1`;
    expect(core.state().shown).toBe(take3);
    await until("the writes' updates", () => paths().includes("/src/styles.css"));
    await new Promise((r) => setTimeout(r, 300));
    expect(await code("/src/styles.css")).toContain("blue");

    // A hand edit, or a git pull, while the take shows.
    msgs.length = 0;
    writeFileSync(
      join(root, "src/Card.tsx"),
      'export function Card() {\n  return <div className="card">By hand</div>;\n}\n',
    );
    await until("the update", () => hmr().length > 0, 8000);
    // Let a second round show up, if one came.
    await new Promise((r) => setTimeout(r, 500));
    // The first update carries both files: the page never renders the new
    // card with the take's style. A busy machine can report the one write
    // twice; a second update then holds the card from disk again, alone.
    const rounds = hmr();
    const files = (m: Msg) => (m.updates ?? []).map((u) => u.path).sort();
    expect(
      rounds.every((m) => m.type === "update"),
      JSON.stringify(rounds),
    ).toBe(true);
    expect(files(rounds[0]!)).toEqual(["/src/Card.tsx", "/src/styles.css"]);
    for (const m of rounds.slice(1)) expect(files(m)).toEqual(["/src/Card.tsx"]);
    expect(core.state().shown).toBe("");
    expect(core.state().takes.find((t) => t.id === take3)?.stale).toEqual(["src/Card.tsx"]);
    expect(await code("/src/Card.tsx")).toContain("By hand");
    expect(await code("/src/styles.css")).not.toContain("blue");
  });

  it("serves the takes of two asks at once, and switches one ask with an update of its files only", async () => {
    // Ask A works; ask B starts beside it, since two runs work at once, so it starts from the disk.
    byMessage.A = {
      steps: [
        { wait: 150 },
        { tool: "src_edit", input: { path: "src/Other.tsx", old: "<p>Other</p>", new: "<p>Other A</p>" } },
        { tool: "src_edit", input: { path: "src/styles.css", old: "red", new: "green" } },
      ],
    };
    byMessage.B = {
      steps: [
        { tool: "src_edit", input: { path: "src/Note.tsx", old: "Note</aside>", new: "Note B</aside>" } },
        { tool: "src_edit", input: { path: "src/styles.css", old: "red", new: "purple" } },
      ],
    };
    const a = await ok<{ run: string }>(post("ask", { message: "A", context }));
    const b = await ok<{ run: string; queued?: number }>(post("ask", { message: "B", context }));
    expect(b.queued).toBeUndefined();
    await until("both runs", () => core.state().running.length === 0 && core.state().showing.length === 2);
    await new Promise((r) => setTimeout(r, 300));
    const [a1, b1] = [`${a.run}-1`, `${b.run}-1`];
    expect(core.state().showing).toEqual([a1, b1]);
    expect(await code("/src/Other.tsx")).toContain("Other A");
    expect(await code("/src/Note.tsx")).toContain("Note B");
    // Both change the style: the newer ask's version shows, and the older take says so.
    expect(await code("/src/styles.css")).toContain("purple");
    expect(core.state().takes.find((t) => t.id === a1)?.covered).toEqual([{ path: "src/styles.css", by: b1 }]);

    // The original for ask B only: one update with B's files, and A's style shows.
    msgs.length = 0;
    const out = await ok<{ showing: string[]; files: string[] }>(post("show", { take: "", run: b.run }));
    expect(out).toEqual({ take: a1, showing: [a1], files: ["src/Note.tsx", "src/styles.css"] });
    await until("the update", () => hmr().length > 0);
    await new Promise((r) => setTimeout(r, 200));
    expect(hmr()).toHaveLength(1);
    expect(paths()).toEqual(["/src/Note.tsx", "/src/styles.css"]);
    expect(await code("/src/styles.css")).toContain("green");
    expect(await code("/src/Other.tsx")).toContain("Other A");

    // Ask B's take again: the same two files, nothing of ask A.
    msgs.length = 0;
    await ok(post("show", { take: b1 }));
    await until("the update", () => hmr().length > 0);
    expect(paths()).toEqual(["/src/Note.tsx", "/src/styles.css"]);
    expect(await code("/src/styles.css")).toContain("purple");

    // A bad run is refused.
    expect((await post("show", { take: "", run: 3 })).status).toBe(400);

    // Keep A's take. B's take holds the style too, so it goes stale and
    // gives way: the page gets A's files and B's original in one round.
    await new Promise((r) => setTimeout(r, 200));
    msgs.length = 0;
    await ok(post("keep", { take: a1 }));
    expect(readFileSync(join(root, "src/styles.css"), "utf8")).toContain("green");
    expect(core.state().showing).toEqual([]);
    expect(core.state().takes.find((t) => t.id === b1)).toMatchObject({ state: "open", stale: ["src/styles.css"] });
    await until("the keep's update", () => hmr().length > 0, 8000);
    await new Promise((r) => setTimeout(r, 500));
    expect(hmr(), JSON.stringify(hmr())).toHaveLength(1);
    expect(paths()).toEqual(["/src/Note.tsx", "/src/Other.tsx", "/src/styles.css"]);
    expect(await code("/src/styles.css")).toContain("green");
    expect(await code("/src/Note.tsx")).not.toContain("Note B");
  });

  it("serves the side-by-side page to a navigation, with the overlay script, and keeps the data routes same-origin", async () => {
    const nav = { "Sec-Fetch-Site": "none", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" };
    const res = await fetch(`${app}/__onsite/studio?path=/projects`, { headers: nav });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/html/);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    const html = await res.text();
    expect(html).toContain('data-onsite-studio=""');
    expect(html).toContain('<script type="module" src="/__onsite/overlay.js"></script>');
    // The page holds nothing from the request.
    expect(html).not.toContain("projects");
    const same = await fetch(`${app}/__onsite/studio`, { headers: { ...nav, "Sec-Fetch-Site": "same-origin" } });
    expect(same.status).toBe(200);
    // Another site, a frame and a POST get no page.
    expect(
      (await fetch(`${app}/__onsite/studio`, { headers: { ...nav, "Sec-Fetch-Site": "cross-site" } })).status,
    ).toBe(403);
    expect((await fetch(`${app}/__onsite/studio`, { headers: { ...nav, "Sec-Fetch-Dest": "iframe" } })).status).toBe(
      403,
    );
    expect((await fetch(`${app}/__onsite/studio`, { method: "POST", headers: { Origin: app } })).status).toBe(405);
    // A navigation to a data route stays refused: only the page's own fetch reads the state.
    expect((await fetch(`${app}/__onsite/state`, { headers: nav })).status).toBe(403);
  });

  it("serves the overlay entry through Vite's own module pipeline in source mode", async () => {
    const res = await fetch(`${app}/__onsite/overlay.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/javascript/);
    // The overlay's imports of @onsite/core get contracts.ts, not the core's Node code.
    const entry = await (await fetch(`${app}/__onsite/overlay.js`)).text();
    const url = /from "([^"]*\/overlay\/src\/overlay\.ts)"/.exec(entry)?.[1] ?? "";
    expect(url).not.toBe("");
    const code = await (await fetch(`${app}${url}`)).text();
    expect(code).toMatch(/core\/src\/contracts\.ts/);
    expect(code).not.toMatch(/core\/src\/index\.ts/);
  });

  it("moves an option of the shown take by HMR, with no flash and no agent call", async () => {
    byMessage.Option = {
      steps: [
        {
          tool: "src_edit",
          input: {
            path: "src/Other.tsx",
            old: "<p>Other A</p>",
            new: "<p style={{ opacity: 0.5 /* onsite:fade */ }}>Other A</p>",
          },
        },
        {
          tool: "take_note",
          input: {
            title: "A faded line",
            why: "A faded line, so the card reads first.",
            points: ["Faded line", "Same text"],
            options: [{ id: "fade", label: "Fade", kind: "range", min: 0, max: 1, step: 0.1, unit: "", default: 0.5 }],
          },
        },
      ],
    };
    const { run } = await ok<{ run: string }>(post("ask", { message: "Option", context }));
    await until("the run", () => core.state().running.length === 0);
    const take = `${run}-1`;
    expect(core.state().showing).toContain(take);
    await new Promise((r) => setTimeout(r, 300));
    msgs.length = 0;
    expect(await ok(post("option", { take, option: "fade", value: 0.8 }))).toEqual({
      value: 0.8,
      path: "src/Other.tsx",
    });
    await until("the update", () => hmr().length > 0);
    expect(paths()).toEqual(["/src/Other.tsx"]);
    // The transform may write 0.8 as .8.
    expect(await code("/src/Other.tsx")).toMatch(/opacity: 0?\.8\b/);
    expect(core.take(take)?.files.find((f) => f.path === "src/Other.tsx")?.after).toContain(
      "opacity: 0.8 /* onsite:fade */",
    );
    await new Promise((r) => setTimeout(r, 200));
    expect(custom("onsite:flash")).toEqual([]);
    // The route checks the shape before the core sees it.
    expect((await post("option", { take, option: "fade", value: { a: 1 } })).status).toBe(400);
    expect((await post("option", { take, option: "fade", value: "high" })).status).toBe(400);
  });

  // After an update, the page fetches the module, and Vite transforms the
  // value that it reads then. A move that lands during that fetch waits for
  // it: the fetched code then imports itself at its own update's URL, not
  // at the next one's, and the next update brings the newest value.
  it("sends an option's next update after the page fetched the last one", async () => {
    const take = core.state().takes.find((t) => t.options?.some((o) => o.id === "fade"))!.id;
    const url = "/src/Other.tsx";
    const fade = (n: number) => new RegExp(`opacity: 0?\\.${n}\\b`);
    const move = async (value: number) => {
      msgs.length = 0;
      await ok(post("option", { take, option: "fade", value }));
    };

    await move(0.4);
    await until("the first update", () => paths().includes(url));
    const first = hmr()[0]?.updates?.[0]?.timestamp;
    // The page fetches the first update: the transform reads 0.4 and waits.
    // Vite 6 stamps with Date.now(): a fetch in the update's millisecond looks stale to it.
    await new Promise((r) => setTimeout(r, 5));
    const h = holdNext("src/Other.tsx");
    const old = code(url);
    await h.started;
    await move(0.3);
    await new Promise((r) => setTimeout(r, 150));
    // Let the fetch end before any check, so a failure leaves no transform waiting.
    const early = hmr();
    h.release();
    expect(early, JSON.stringify(early)).toEqual([]);
    await until("the second update", () => paths().includes(url));
    const fetchedCode = await old;
    expect(fetchedCode).toMatch(fade(4));
    // The React plugin for the latest Vite imports the module itself.
    if (v.name === "latest") expect(fetchedCode).toContain(`"/src/Other.tsx?t=${first}"`);
    expect(await code(url)).toMatch(fade(3));

    // When the page does not fetch an update, the next one goes out all the same.
    await move(0.6);
    await until("the third update", () => paths().includes(url));
    await move(0.2);
    await until("the fourth update", () => paths().includes(url), 3000);
    expect(await code(url)).toMatch(fade(2));
  });

  it("sends a switch's update after the page fetched its files' last update", async () => {
    byMessage.Pair = {
      steps: [
        { tool: "src_edit", input: { path: "src/Card.tsx", old: "By hand", new: "By hand, paired" } },
        { tool: "src_edit", input: { path: "src/styles.css", old: "green", new: "orange" } },
      ],
    };
    msgs.length = 0;
    const { run } = await ok<{ run: string }>(post("ask", { message: "Pair", context }));
    await until("the run", () => core.state().running.length === 0);
    await until("the writes' updates", () => paths().includes("/src/styles.css"));
    // The page fetches the style's update: the transform reads the take's style and waits.
    await new Promise((r) => setTimeout(r, 5));
    const h = holdNext("src/styles.css");
    const old = code("/src/styles.css");
    await h.started;
    // The original for this ask: its one update waits for that fetch.
    msgs.length = 0;
    const shown = ok(post("show", { take: "", run }));
    await new Promise((r) => setTimeout(r, 150));
    const early = hmr();
    h.release();
    expect(early, JSON.stringify(early)).toEqual([]);
    await shown;
    await until("the update", () => hmr().length > 0);
    expect(paths()).toEqual(["/src/Card.tsx", "/src/styles.css"]);
    expect(await old).toContain("orange");
    const style = await code("/src/styles.css");
    expect(style).toContain("green");
    expect(style).not.toContain("orange");
  });

  // Vite sends this update on its own, at once: the plugin only adds the
  // take's other files. A fetch that read the take's code and ends after it
  // must not stay in Vite's cache.
  it("serves the original of every file when a file changes on disk during a fetch", async () => {
    byMessage.Disk = {
      steps: [
        { tool: "src_edit", input: { path: "src/Card.tsx", old: "By hand", new: "By hand, on disk" } },
        { tool: "src_edit", input: { path: "src/styles.css", old: "green", new: "teal" } },
      ],
    };
    msgs.length = 0;
    const { run } = await ok<{ run: string }>(post("ask", { message: "Disk", context }));
    await until("the run", () => core.state().running.length === 0);
    await until("the writes' updates", () => paths().includes("/src/styles.css"));
    const h = holdNext("src/styles.css");
    const old = code("/src/styles.css");
    await h.started;
    // A hand edit of the card: the take goes stale, and its style's original joins Vite's update.
    msgs.length = 0;
    writeFileSync(
      join(root, "src/Card.tsx"),
      'export function Card() {\n  return <div className="card">By hand, again</div>;\n}\n',
    );
    await until("the update", () => paths().includes("/src/styles.css"), 8000);
    h.release();
    expect(core.state().takes.find((t) => t.id === `${run}-1`)?.stale).toEqual(["src/Card.tsx"]);
    expect(await old).toContain("teal");
    const style = await code("/src/styles.css");
    expect(style).toContain("green");
    expect(style).not.toContain("teal");
  });
});
