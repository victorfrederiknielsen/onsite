// The Onsite plugin. In `vite serve` only, it:
//
// - stamps the app's JSX with its source (stamp.ts), before the JSX transform;
// - hosts the core in the dev server's process and answers the routes under
//   /__onsite/ (routes.ts);
// - sends the core's events to the page over Vite's own WebSocket;
// - serves the shown take's files in place of the disk's (`load`,
//   `resolveId`) and switches takes in one HMR round;
// - adds the overlay to the page;
// - serves the side-by-side page at STUDIO_PATH (studio.ts).

import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type CoreEvent,
  type FlashEvent,
  LOOK_FILES_PATH,
  type Marks,
  type OnsiteCore,
  OnsiteError,
  type OnsiteOptions,
  OVERLAY_PATH,
  ROUTE_PREFIX,
  STUDIO_PATH,
  type TakeId,
  TMP_MARK,
} from "@onsite/core";
import type { EnvironmentModuleNode, Plugin, ViteDevServer } from "vite";
import { altMarks } from "./alt.ts";
import { type CoreInput, makeCore } from "./core.ts";
import { marksOf } from "./marks.ts";
import { sameOrigin } from "./origin.ts";
import { type Handlers, sendError, serveRoute } from "./routes.ts";
import { stamp } from "./stamp.ts";
import { serveStudio } from "./studio.ts";
import { inFolders, Shown, toFiles } from "./takes.ts";

/** Options for tests only. They are not part of the published API. */
export interface Internal {
  /** Makes the core in place of the real one. */
  core?: (o: CoreInput) => OnsiteCore | Promise<OnsiteCore>;
  /** The bundled overlay file. Default: `overlay.js` next to this module, when it exists (published mode). */
  overlayFile?: string;
  /** The overlay's entry module, for source mode. Default: the entry of @onsite/overlay. */
  overlayEntry?: string;
  /** How long a batched HMR round waits for Vite's hotUpdate hook, in milliseconds. Default 1000. */
  batchWait?: number;
  /** How long a module's next update waits for the page to start to fetch its last one, in milliseconds. Default 500. */
  fetchStart?: number;
}

const here = dirname(fileURLToPath(import.meta.url));

/**
 * The core of each Vite root in this process. It is on globalThis, because
 * a restart of the dev server loads the config again and so makes a new
 * plugin, maybe from a new copy of this module.
 */
const shared = globalThis as { [k: symbol]: Map<string, Promise<OnsiteCore>> | undefined };
const CORES = Symbol.for("onsite.cores");
const cores = shared[CORES] ?? new Map<string, Promise<OnsiteCore>>();
shared[CORES] = cores;

/** Drops Vite's query from a module ID. */
const cleanId = (id: string) => id.replace(/[?#].*$/, "");

const isFile = (p: string) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

const readOrNull = (p: string) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return null;
  }
};

/** A workspace package's entry module, or "" when it cannot be found (as in the published package). */
function entryOf(pkg: string): string {
  try {
    return createRequire(import.meta.url).resolve(pkg);
  } catch {
    return "";
  }
}

/** The plugin, with options for tests. `onsite()` in index.ts calls it without them. */
export function createPlugin(opts: OnsiteOptions = {}, internal: Internal = {}): Plugin {
  if (opts.enabled === false) return { name: "onsite" };

  let root = "";
  let base = "/";
  let rels: string[] = [];
  let folders: string[] = [];
  let server: ViteDevServer | undefined;
  let core: OnsiteCore | undefined;
  let ready: Promise<OnsiteCore> | undefined;
  let closing: Promise<void> | undefined;
  const shown = new Shown();

  // Published mode serves the bundled file; source mode sends the entry
  // through the dev server's own module pipeline.
  const bundled = internal.overlayFile ?? join(here, "overlay.js");
  const published = existsSync(bundled);
  const entry = published ? "" : (internal.overlayEntry ?? entryOf("@onsite/overlay"));
  // The overlay uses only types and constants from @onsite/core. In source
  // mode its imports of "@onsite/core" get contracts.ts, so the core's Node
  // code (node:crypto) never reaches the browser, as in the overlay's own build.
  const overlayDir = entry ? dirname(entry) : "";
  const coreEntry = entry ? entryOf("@onsite/core") : "";
  const contracts = coreEntry ? join(dirname(coreEntry), "contracts.ts") : "";

  const rel = (abs: string) => relative(root, abs).split(sep).join("/");
  /** Whether a resolved module ID is the app's own code: a file in a source folder, outside node_modules. */
  const ownCode = (id: string) => {
    const file = cleanId(id);
    return inFolders(file, folders) && !file.includes(`${sep}node_modules${sep}`);
  };
  /**
   * Whether an import specifier names a package, by the importer's folder
   * and the specifier. An import that does not resolve is not kept, so it
   * is asked again after its file appears.
   */
  const packages = new Map<string, Promise<boolean>>();
  const inScope = (path: string) => inFolders(resolve(root, path), folders);
  const log = (msg: string, e?: unknown) =>
    server?.config.logger.error(`[onsite] ${msg}${e ? `: ${(e as Error)?.stack ?? e}` : ""}`, { timestamp: true });

  // ─── HMR ──────────────────────────────────────────────────────────────

  /** A switch's update that waits for Vite's hotUpdate hook. */
  let batch: { anchor: string; mods: EnvironmentModuleNode[]; sent: () => void } | null = null;
  /** Runs once, after Vite sends the next update. */
  let afterSend: (() => void) | null = null;
  /** The files whose watcher change the plugin checks with the core now, in its watchChange hook. */
  const watching = new Map<string, Promise<void>>();

  /** The client modules of files. A file that only a take added and that nothing serves now loses its module. */
  const modsOf = (files: Iterable<string>): EnvironmentModuleNode[] => {
    const mods: EnvironmentModuleNode[] = [];
    if (!server) return mods;
    const env = server.environments.client;
    for (const file of files) {
      for (const m of env.moduleGraph.getModulesByFile(file) ?? []) {
        // Forget its module, so no update reaches a dead end.
        if (!isFile(file) && shown.get(file) === undefined) {
          env.moduleGraph.invalidateModule(m);
          continue;
        }
        mods.push(m);
      }
    }
    return mods;
  };

  /**
   * The last update of each module that the plugin sent: when it went out,
   * and whether a fetch of the module started since.
   */
  const lastUpdate = new WeakMap<EnvironmentModuleNode, { at: number; fetching: boolean }>();

  /**
   * Marks modules as changed, as Vite does for a file that changed on disk,
   * right before their update goes out. `reloadModule`, and the modules that
   * the hotUpdate hook adds, get only an HMR invalidation. Vite then still
   * caches a transform that read the old code before the change and ends
   * after it, and serves it for the update.
   */
  const changing = (mods: Iterable<EnvironmentModuleNode>) => {
    if (!server) return;
    const graph = server.environments.client.moduleGraph;
    const seen = new Set<EnvironmentModuleNode>();
    for (const m of mods) {
      graph.invalidateModule(m, seen);
      lastUpdate.set(m, { at: Date.now(), fetching: false });
    }
  };

  /**
   * Waits until the page has fetched the last update of each module, before
   * the next one goes out. The React plugin's code imports the module
   * itself, and Vite gives that import the URL of the newest update when it
   * transforms the module. So a page that fetches an update after the next
   * one went out gets the newer code too, runs it first and its own older
   * code last, and the older code stays. A fetch must start within
   * `fetchStart` (500 ms), since the page may not use the module, and end
   * within 2 s; then the update goes out anyway.
   */
  const fetched = async (mods: EnvironmentModuleNode[]) => {
    if (!server) return;
    const env = server.environments.client;
    const start = internal.fetchStart ?? 500;
    const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
    await Promise.all(
      mods.map(async (m) => {
        const s = lastUpdate.get(m);
        if (!s) return;
        while (!s.fetching && !m.transformResult && Date.now() < s.at + start) await pause(5);
        if (lastUpdate.get(m) === s) lastUpdate.delete(m);
        if (!s.fetching || m.transformResult) return;
        // The fetch runs now, and Vite gives back its transform. When it
        // ended and Vite dropped its result since, Vite transforms anew.
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          env.transformRequest(m.url).catch(() => undefined),
          new Promise<void>((ok) => {
            timer = setTimeout(ok, 2000);
          }),
        ]);
        clearTimeout(timer);
      }),
    );
  };

  /** Sends the update of one module on its own. */
  const reload = async (m: EnvironmentModuleNode) => {
    if (!server) return;
    changing([m]);
    await server.environments.client.reloadModule(m);
  };

  /**
   * Vite handles a real change of `anchor` now: its hotUpdate hook carries
   * the modules of every file too, so they go out in that one update.
   * Nothing waits for it; when the hook does not run in time, the batch drops.
   */
  const joinChange = (anchor: string, files: string[]) => {
    const b = { anchor, mods: modsOf(new Set([anchor, ...files])), sent: () => clearTimeout(timer) };
    const timer = setTimeout(() => {
      if (batch === b) batch = null;
    }, internal.batchWait ?? 1000);
    batch = b;
  };

  /**
   * Hot-updates the modules of files in one HMR round, so the page never
   * renders a mix of two takes. Vite has no public call that updates several
   * modules at once: `reloadModule` sends one update per module. So the
   * plugin starts Vite's own file-change path for one of the files, by
   * emitting the watcher's `change` event, and its `hotUpdate` hook answers
   * with the modules of every file. Vite then sends them in one `update`
   * message, which its client applies together.
   *
   * This relies on the watcher's `change` event, which Vite does not
   * document for plugins. When the hook does not run within `batchWait`
   * (1 s), each module gets its own update instead.
   *
   * Before the update goes out, it waits until the page has fetched the
   * last update of each module (`fetched`).
   */
  const update = async (files: string[]) => {
    if (!server || files.length === 0) return;
    const mods = modsOf(files);
    if (mods.length === 0) return;
    await fetched(mods);
    if (mods.length === 1) return reload(mods[0]!);
    const anchor = mods[0]!.file!;
    const sent = new Promise<boolean>((ok) => {
      const timer = setTimeout(() => {
        batch = null;
        ok(false);
      }, internal.batchWait ?? 1000);
      batch = {
        anchor,
        mods,
        sent: () => {
          clearTimeout(timer);
          ok(true);
        },
      };
    });
    server.watcher.emit("change", anchor);
    if (!(await sent)) for (const m of mods) await reload(m);
  };

  // Every change to the served files goes through one queue, in order.
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = (work: () => Promise<void>): Promise<void> => {
    const p = queue.then(work).catch((e) => log("an HMR update failed", e));
    queue = p;
    return p;
  };

  const sendFlash = (f: FlashEvent) => server?.ws.send("onsite:flash", f);

  // ─── Core events ──────────────────────────────────────────────────────

  /** The newest write of each take that did not show yet, to flash when the run shows it. */
  const pending = new Map<TakeId, FlashEvent>();
  /** The take that a Keep through the routes keeps now. */
  let keeping: TakeId | null = null;
  /** The newest switch round, for the show route's answer. */
  let round: { n: number; files: string[]; done: Promise<void> } = { n: 0, files: [], done: Promise.resolve() };

  /**
   * The files that a keep, an undo or a recovery writes now. Vite's
   * watcher sees each file on its own, so the hotUpdate hook holds their
   * updates; when the core has written them all, they go out in one round,
   * with the files of a switch that came meanwhile (`extra`).
   */
  let hold: {
    change: string;
    files: Set<string>;
    seen: Set<string>;
    extra: Set<string>;
    /** Resolves when the watcher has reported every file. */
    allSeen?: () => void;
    /** Resolves when the round went out. */
    done: Promise<void>;
    sent: () => void;
  } | null = null;

  const onWriting = (e: Extract<CoreEvent, { type: "writing" }>) => {
    let sent = () => {};
    const done = new Promise<void>((ok) => {
      sent = ok;
    });
    const files = new Set(e.files.filter(inScope).map((p) => resolve(root, p)));
    hold = { change: e.change, files, seen: new Set(), extra: new Set(), done, sent };
  };

  const onWritten = (e: Extract<CoreEvent, { type: "written" }>) => {
    const h = hold;
    if (!h || h.change !== e.change) return;
    enqueue(async () => {
      // The watcher reports a write a moment after it lands: wait for each
      // file, at most batchWait. A late report then gets its own update.
      if (h.seen.size < h.files.size) {
        await new Promise<void>((ok) => {
          const timer = setTimeout(ok, internal.batchWait ?? 1000);
          h.allSeen = () => {
            clearTimeout(timer);
            ok();
          };
        });
      }
      if (hold === h) hold = null;
      await update([...new Set([...h.files, ...h.extra])].sort());
    }).finally(h.sent);
  };

  /** Serves the files of the shown takes, merged in run order by the core. Returns the files whose contents changed. */
  const serveShown = (ids: TakeId[]) => {
    if (!core) return [];
    return shown.set(ids, toFiles(root, folders, core.shownFiles()));
  };

  const onShown = (e: Extract<CoreEvent, { type: "shown" }>) => {
    // Keep: the page already shows the take, so stop serving it with no HMR
    // round. The files that land on disk arrive as a normal update with
    // nothing new in view. The core sends reason "keep" before it writes any
    // file, and only when the kept take shows; when another take of its run
    // shows, it sends reason "show", and the plugin runs a normal round back
    // to the original first. Other runs' takes stay served.
    if (e.reason === "keep" && keeping !== null && e.before.includes(keeping) && !e.showing.includes(keeping)) {
      serveShown(e.showing);
      pending.delete(keeping);
      return;
    }
    const changed = serveShown(e.showing);
    const added = e.showing.filter((id) => !e.before.includes(id));
    // A keep or an undo writes files now: the switch joins their round.
    if (hold) {
      for (const f of changed) hold.extra.add(f);
      for (const id of added) pending.delete(id);
      round = { n: round.n + 1, files: changed.map(rel), done: hold.done };
      return;
    }
    // A file of a shown take changed on disk, and Vite handles that change
    // now (the watchChange hook waits for the core). The take's other files
    // join that update, so the original lands in one round. When
    // more than one run's take went stale, each joins the same update.
    if (e.reason === "stale" && watching.size > 0 && (!batch || watching.has(batch.anchor))) {
      if (batch) {
        for (const m of modsOf(changed)) if (!batch.mods.includes(m)) batch.mods.push(m);
      } else {
        const anchor = changed.find((f) => watching.has(f)) ?? [...watching.keys()][0]!;
        joinChange(anchor, changed);
      }
      round = { n: round.n + 1, files: changed.map(rel), done: Promise.resolve() };
      return;
    }
    const flashes = e.reason === "run" ? added.flatMap((id) => pending.get(id) ?? []) : [];
    for (const id of added) pending.delete(id);
    const done = enqueue(async () => {
      await update(changed);
      for (const f of flashes) sendFlash(f);
    });
    round = { n: round.n + 1, files: changed.map(rel), done };
  };

  const onWrote = (e: Extract<CoreEvent, { type: "wrote" }>) => {
    if (!core || !inScope(e.path)) return;
    // The person moved an option: the page updates by HMR, and nothing flashes.
    if (e.by === "person") {
      if (!shown.ids.includes(e.take)) return;
      const changed = serveShown(shown.ids);
      enqueue(() => update(changed));
      return;
    }
    // The marks come from the content that this write wrote, now, before a
    // later write can shift its lines.
    const content = core.take(e.take)?.files.find((f) => f.path === e.path)?.after;
    const marks: Marks =
      typeof content === "string"
        ? marksOf(e.path, content, [{ from: e.from, to: e.to }])
        : { stamps: [], selectors: [] };
    const flash: FlashEvent = { take: e.take, path: e.path, from: e.from, to: e.to, marks };
    if (!shown.ids.includes(e.take)) {
      pending.set(e.take, flash);
      return;
    }
    const changed = serveShown(shown.ids);
    // A newer run's shown take serves this file: the write does not show, so nothing flashes.
    const covered = typeof content === "string" && shown.get(resolve(root, e.path)) !== content;
    enqueue(async () => {
      await update(changed);
      if (!covered) sendFlash(flash);
    });
  };

  const onEvent = (e: CoreEvent) => {
    try {
      if (e.type === "state") server?.ws.send("onsite:state", e.state);
      else if (e.type === "text") {
        const { type: _, ...text } = e;
        server?.ws.send("onsite:text", text);
      } else if (e.type === "wrote") onWrote(e);
      else if (e.type === "shown") onShown(e);
      else if (e.type === "writing") onWriting(e);
      else if (e.type === "written") onWritten(e);
      // After the HMR updates before it, so the page draws the newest writes.
      else if (e.type === "look") {
        const look = { id: e.id, run: e.run, stamps: e.stamps };
        enqueue(async () => {
          server?.ws.send("onsite:look", look);
        });
      }
    } catch (err) {
      log(`the ${e.type} event failed`, err);
    }
  };

  const start = async (): Promise<OnsiteCore> => {
    // server.restart() makes the new server before it closes the old one. So
    // close the old core first: two cores must never write one log.
    const old = cores.get(root);
    if (old) {
      try {
        await (await old).close();
      } catch {
        // The old core never started.
      }
    }
    const input: CoreInput = { root, src: rels, model: opts.model, pages };
    const c = await (internal.core ?? makeCore)(input);
    core = c;
    c.on(onEvent);
    // Before the first module is served: show the takes that the core holds,
    // so a restart of the dev server shows the same takes.
    serveShown(c.state().showing);
    return c;
  };

  /**
   * How many pages can answer a look: the open WebSocket clients of the
   * dev server. When the server does not tell, one may.
   */
  const pages = () => {
    const clients = (server?.ws as { clients?: Set<unknown> } | undefined)?.clients;
    return clients ? clients.size : server ? 1 : 0;
  };

  /**
   * Serves a look's picture from `.onsite/looks/`: a GET from the page's
   * own origin, as every route, of a file that a look in the log has.
   */
  const serveLookFile = async (req: IncomingMessage, res: ServerResponse, name: string) => {
    try {
      if (!sameOrigin(req)) throw new OnsiteError("bad_origin", "Only the dev server's own page may call Onsite.");
      if (req.method !== "GET" && req.method !== "HEAD") throw new OnsiteError("not_found", "No such route.");
      const file = (await need()).lookFile(name);
      if (!file || !isFile(file)) throw new OnsiteError("not_found", "No such picture.");
      res.statusCode = 200;
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Length", String(statSync(file).size));
      if (req.method === "HEAD") return void res.end();
      createReadStream(file)
        .on("error", (e) => sendError(res, e))
        .pipe(res);
    } catch (e) {
      sendError(res, e);
    }
  };

  /** Waits for the core. Rejects when it failed to start. */
  const need = (): Promise<OnsiteCore> => {
    if (!ready) return Promise.reject(new Error("Onsite has not started."));
    return ready;
  };

  /** Waits for the core before a module is served; never rejects. */
  const settled = async () => {
    try {
      await ready;
    } catch {
      // The failure was logged; the disk's files are served.
    }
  };

  // ─── Routes ───────────────────────────────────────────────────────────

  const withCore = async <T>(f: (c: OnsiteCore) => Promise<T> | T) => f(await need());
  const handlers: Handlers = {
    "GET state": () => withCore((c) => c.state()),
    "POST ask": (r) => withCore((c) => c.ask(r)),
    "POST stop": (r) =>
      withCore(async (c) => {
        await c.stop(r.run);
        return {};
      }),
    "POST cancel": (r) =>
      withCore(async (c) => {
        await c.cancel(r.run);
        return {};
      }),
    "POST show": (r) =>
      withCore(async (c) => {
        const before = round.n;
        await c.show(r.take, r.run);
        const r2 = round;
        const answer = (files: string[]) => {
          const s = c.state();
          return { take: s.shown, showing: s.showing, files };
        };
        if (r2.n === before) return answer([]);
        await r2.done;
        return answer(r2.files);
      }),
    "POST keep": (r) =>
      withCore(async (c) => {
        keeping = r.take;
        try {
          return await c.keep(r.take);
        } catch (e) {
          // The keep failed: serve what the core shows now.
          const changed = serveShown(c.state().showing);
          await enqueue(() => update(changed));
          throw e;
        } finally {
          keeping = null;
        }
      }),
    "POST skip": (r) => withCore((c) => c.skip(r.take)),
    "POST again": (r) => withCore((c) => c.again(r.take)),
    "POST undo": (r) => withCore((c) => c.undo(r.change)),
    "POST comment": (r) => withCore((c) => c.comment(r)),
    "POST resolve": (r) =>
      withCore(async (c) => {
        await c.resolve(r);
        return {};
      }),
    "GET marks": () =>
      withCore((c) =>
        altMarks({
          core: c,
          shown: c.state().shown,
          served: (p) => {
            const abs = resolve(root, p);
            return shown.get(abs) ?? readOrNull(abs);
          },
          disk: (p) => readOrNull(resolve(root, p)),
          inScope,
        }),
      ),
    "GET changes": () => withCore((c) => c.changes()),
    "GET diff": (r) => withCore((c) => c.diff(r)),
    "POST export": (r) => withCore((c) => c.export(r)),
    "GET prefs": () => withCore((c) => c.prefs()),
    "POST prefs": (r) => withCore((c) => c.setPrefs(r)),
    "GET info": () => withCore((c) => c.info()),
    "GET skills": () => withCore(async (c) => ({ skills: await c.skills() })),
    "GET presets": () => withCore(async (c) => ({ presets: await c.presets() })),
    "POST preset": (r) => withCore((c) => c.savePreset(r)),
    "POST delete-preset": (r) =>
      withCore(async (c) => {
        await c.deletePreset(r.id);
        return {};
      }),
    // The person moved an option in a take's card: the core rewrites the value, HMR shows it.
    "POST option": (r) => withCore((c) => c.setOption(r)),
    // The overlay's pictures for a look; the first tab that answers wins.
    "POST look": (r) =>
      withCore(async (c) => {
        await c.look(r);
        return {};
      }),
  };

  // ─── The plugin ───────────────────────────────────────────────────────

  return {
    name: "onsite",
    apply: "serve",
    // Before the JSX transform, so the stamp sees JSX.
    enforce: "pre",

    config(user) {
      // Leave a disabled watcher disabled.
      if (user.server?.watch === null) return;
      // Vite concatenates these with the app's own ignores. The atomic write's
      // temporary file and the log never reach the watcher.
      return { server: { watch: { ignored: [`**/*${TMP_MARK}*`, "**/.onsite/**"] } } };
    },

    configResolved(c) {
      root = c.root;
      base = c.base || "/";
      rels = (opts.src ?? ["src"]).map((s) => s.replace(/^\.\//, "").replace(/\/+$/, ""));
      folders = rels.map((s) => resolve(root, s));
    },

    configureServer(s) {
      server = s;
      ready = start();
      cores.set(root, ready);
      ready.catch((e) => log("the core did not start; the app runs without Onsite", e));

      // Tell a waiting switch when Vite has sent its update.
      const hot = s.environments.client.hot;
      const sendHot = hot.send.bind(hot) as (...a: unknown[]) => void;
      hot.send = ((...a: unknown[]) => {
        sendHot(...a);
        const p = a[0] as { type?: string } | undefined;
        if (p && typeof p === "object" && (p.type === "update" || p.type === "full-reload")) {
          const f = afterSend;
          afterSend = null;
          f?.();
        }
      }) as typeof hot.send;

      s.middlewares.use((req, res, next) => {
        let url: URL;
        try {
          url = new URL(req.url ?? "/", "http://onsite.invalid");
        } catch {
          return next();
        }
        let path = url.pathname;
        if (base !== "/" && path.startsWith(base)) path = `/${path.slice(base.length)}`;
        if (!path.startsWith(ROUTE_PREFIX)) return next();
        if (path === OVERLAY_PATH) {
          if (!published) return next(); // source mode: Vite's own pipeline serves it
          readFile(bundled, "utf8").then(
            (code) => {
              res.setHeader("Content-Type", "text/javascript; charset=utf-8");
              res.setHeader("Cache-Control", "no-store");
              res.end(code);
            },
            (e) => sendError(res, e),
          );
          return;
        }
        // The side-by-side page: a page the person opens, not a data route (studio.ts).
        if (path === STUDIO_PATH) {
          serveStudio(req, res, base);
          return;
        }
        if (path.startsWith(LOOK_FILES_PATH)) {
          void serveLookFile(req, res, path.slice(LOOK_FILES_PATH.length));
          return;
        }
        void serveRoute(req, res, path, url.searchParams, handlers, need);
      });
    },

    closeBundle() {
      if (ready && cores.get(root) === ready) cores.delete(root);
      closing ??= (async () => {
        try {
          await (await ready)?.close();
        } catch {
          // Nothing to close.
        }
      })();
      return closing;
    },

    // A file changed on disk: the core checks whether an open take holds it
    // and went stale. Vite waits for this hook before its HMR update, so a
    // stale shown take stops being served before the update loads the file.
    watchChange(id) {
      const file = cleanId(id);
      if (!core || !inFolders(file, folders)) return;
      // The plugin's own change event of a switch: no file changed.
      if (batch?.anchor === file) return;
      // Vite calls this hook once per environment: check the file once.
      const running = watching.get(file);
      if (running) return running;
      const c = core;
      const check = (async () => {
        try {
          await c.diskChanged([rel(file)]);
        } catch (e) {
          log("a check of a changed file failed", e);
        } finally {
          watching.delete(file);
        }
      })();
      watching.set(file, check);
      return check;
    },

    hotUpdate(o) {
      if (this.environment.name !== "client") return;
      // A switch's batch: the anchor file's change carries every module.
      // Vite marked the anchor's modules as changed; the others need it too.
      if (batch && o.file === batch.anchor) {
        const b = batch;
        batch = null;
        afterSend = b.sent;
        changing(b.mods);
        return b.mods;
      }
      // A file that a keep or an undo writes: its update waits for the
      // change's one round.
      const h = hold;
      if (h?.files.has(o.file)) {
        h.seen.add(o.file);
        if (h.seen.size >= h.files.size) h.allSeen?.();
        return [];
      }
    },

    resolveId: {
      order: "pre",
      async handler(source, importer) {
        const id = cleanId(source);
        if (id === OVERLAY_PATH && entry) return entry;
        if (id === "@onsite/core" && contracts && importer && cleanId(importer).startsWith(overlayDir + sep))
          return contracts;
        // A file that only the shown take adds, by its absolute path (such as
        // the React plugin's import of a module's own exports) or by its
        // root-relative URL (as the page asks for it).
        if (id.startsWith("/") && root) {
          await settled();
          for (const abs of [id, join(root, id)]) {
            if (inFolders(abs, folders) && shown.get(abs) !== undefined && !isFile(abs)) return abs;
          }
          if (!importer) return null;
        }
        if (!importer || !inFolders(cleanId(importer), folders)) return null;
        await settled();
        return shown.resolveNew(source, cleanId(importer), isFile);
      },
    },

    async load(id) {
      const file = cleanId(id);
      if (!inFolders(file, folders)) return null;
      // A fetch of a module whose update went out has started: its next update waits for it.
      if (this.environment?.name === "client") {
        for (const m of server?.environments.client.moduleGraph.getModulesByFile(file) ?? []) {
          const s = lastUpdate.get(m);
          if (s) s.fetching = true;
        }
      }
      await settled();
      return shown.get(file) ?? null;
    },

    transform: {
      order: "pre",
      async handler(code, id) {
        const file = cleanId(id);
        if (!inFolders(file, folders) || !/\.[jt]sx$/.test(file) || file.includes(`${sep}node_modules${sep}`))
          return null;
        // A bare specifier names a package unless Vite resolves it into a
        // source folder, as an alias such as "@/components" does. An import
        // that does not resolve gets no stamp.
        const isPackage =
          opts.stampPackages === false
            ? null
            : (spec: string) => {
                const key = `${dirname(file)}\0${spec}`;
                let answer = packages.get(key);
                if (!answer) {
                  answer = this.resolve(spec, file, { skipSelf: true }).then(
                    (r) => {
                      if (!r) packages.delete(key);
                      return Boolean(r) && !ownCode(r!.id);
                    },
                    () => {
                      packages.delete(key);
                      return false;
                    },
                  );
                  packages.set(key, answer);
                }
                return answer;
              };
        const out = await stamp(code, rel(file), { isPackage });
        return out ? { code: out.code, map: out.map } : null;
      },
    },

    transformIndexHtml() {
      return [{ tag: "script", attrs: { type: "module", src: `${base}${OVERLAY_PATH.slice(1)}` }, injectTo: "body" }];
    },
  };
}
