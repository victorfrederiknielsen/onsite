// A fake Onsite server for building the overlay alone. It is a Vite plugin
// that answers every route of the contract (contracts.ts, Routes) with
// scripted data, and sends the WebSocket events (WsEvents) of a scripted
// run. It writes no file and runs no agent.
//
// Run it with `npm run dev:overlay` from the repository root.

import type { IncomingMessage, ServerResponse } from "node:http";
import type {
  AltMarks,
  AskRequest,
  ChangeResponse,
  ChangesView,
  CommentRequest,
  CommentView,
  DiffResponse,
  DockAnchor,
  Entry,
  ErrorBody,
  ExportRequest,
  ExportResponse,
  LiveStep,
  LookRequest,
  NoteCard,
  OptionRequest,
  OptionResponse,
  OptionView,
  PageSnapshot,
  Prefs,
  ResolveRequest,
  RouteKey,
  Routes,
  ShowRequest,
  TakeRequest,
  TakeView,
  ThreadState,
  UndoRequest,
  WsEventName,
  WsEvents,
} from "@onsite/core";
import {
  ASK_TITLE_MAX,
  BUILTIN_PRESETS,
  DEFAULT_RUNS_AT_ONCE,
  type InfoResponse,
  MAX_QUEUE,
  MAX_RUNNING,
  MAX_TAKES,
  type Preset,
  type PresetRequest,
  type SkillInfo,
} from "@onsite/core";
import type { Plugin, ViteDevServer } from "vite";

/** Options of the fake server. */
export interface FakeServerOptions {
  /** The overlay's entry module, served at /__onsite/overlay.js. */
  entry: string;
  /** Milliseconds between the steps of a scripted run. Default 600. */
  pace?: number;
  /** The state to start from. Default: an empty thread. */
  initial?: ThreadState;
}

/** The page of an ask that the fake server makes itself, such as Ask again. */
const PAGE: PageSnapshot = {
  route: "/",
  title: "Onsite dev page",
  viewport: { w: 1280, h: 800 },
  scheme: "light",
  outline: "",
  text: "",
  cut: false,
};

/** The stamps of the dev page (dev/index.html), for flashes and the Alt view. */
export const PAGE_STAMPS = {
  title: "src/pages/Projects.tsx:14:7",
  card: "src/components/ProjectCard.tsx:9:5",
  budget: "src/components/ProjectCard.tsx:21:9",
  button: "src/pages/Projects.tsx:18:9",
};

/** The note of each take of a scripted run, as take_note cleans it: short names, no paths. */
export const FAKE_NOTES: readonly string[] = [
  "A bar in ProjectCard fills as the budget is used, so you see at a glance how much is left before you read a number.",
  "A ring with the amount left in the middle puts the one number that matters first, and keeps the card calm.",
  "A bigger title on the Projects page makes the page easier to scan, so each card reads as part of one list.",
];

/** The note card of each take of a scripted run: the why line is the take's plain note. */
export const FAKE_CARDS: readonly NoteCard[] = [
  {
    title: "A budget bar",
    why: FAKE_NOTES[0]!,
    points: ["**A bar** under the budget fills as it is used", "The amount left sits next to the bar"],
  },
  {
    title: "A ring with the amount left",
    why: FAKE_NOTES[1]!,
    points: ["**A ring** around the amount left", "The total moves to a quiet line below"],
  },
  {
    title: "A bigger title",
    why: FAKE_NOTES[2]!,
    points: ["**Bigger** page title", "Less space above the cards"],
  },
];

/** The options of take 1 of a scripted run: one choice and one range. Takes 2 and 3 have none. */
export const FAKE_OPTIONS: readonly OptionView[] = [
  {
    id: "fill",
    label: "Bar fill",
    kind: "choice",
    values: [
      { value: "solid", label: "Solid" },
      { value: "striped", label: "Striped" },
    ],
    default: "solid",
    path: "src/styles.css",
    value: "solid",
  },
  {
    id: "height",
    label: "Bar height",
    kind: "range",
    min: 4,
    max: 16,
    step: 2,
    unit: "px",
    default: 8,
    path: "src/styles.css",
    value: 8,
  },
];

/** The concept of each take of a scripted run, from its "Take N: …" line. */
export const FAKE_LABELS: readonly string[] = ["a budget bar", "a ring with the amount left", "a bigger title"];

const DOCKS: readonly DockAnchor[] = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
];

/** The fake app's skills: two project skills and one user skill. `enabled` here is the default. */
export const FAKE_SKILLS: readonly SkillInfo[] = [
  {
    id: "project:ledgerly-design",
    name: "ledgerly-design",
    description:
      "Ledgerly's design system: color tokens, the spacing scale, the type ramp, and the Card, Table and Button components. Use it for any visual change in this app.",
    source: "project",
    path: ".claude/skills/ledgerly-design",
    enabled: true,
  },
  {
    id: "project:ui-copy",
    name: "ui-copy",
    description:
      "How Ledgerly writes interface text: plain words, sentence case, short labels, no exclamation marks. Use it when a change adds or rewrites text.",
    source: "project",
    path: ".claude/skills/ui-copy",
    enabled: true,
  },
  {
    id: "user:frontend-design",
    name: "frontend-design",
    description:
      "Guidance for distinctive, intentional visual design when building new UI or reshaping an existing one: typography, color and layout choices that do not read as templated defaults.",
    source: "user",
    path: "~/.claude/skills/frontend-design",
    enabled: false,
  },
];

/** The fake app's own preset, saved in its .onsite/presets.json. */
export const FAKE_PRESET: Preset = {
  id: "p1a2b3c4d",
  name: "Match the invoice table",
  message:
    "Make what I selected look and behave like the table on the Invoices page: the same row height, column alignment, and hover and empty states.",
  count: 2,
  source: "project",
};

/** The plugin's `model` option in the fake app. */
export const FAKE_PLUGIN_MODEL = "claude-sonnet-5-5";

export function emptyState(): ThreadState {
  return { entries: [], takes: [], comments: [], asks: [], shown: "", showing: [], running: [], seq: 0 };
}

/** A title cleaned as the core cleans it: one line, at most ASK_TITLE_MAX characters. */
function cleanTitle(s: string): string {
  const t = s.replace(/[\s\p{Cc}]+/gu, " ").trim();
  return t.length > ASK_TITLE_MAX ? `${t.slice(0, ASK_TITLE_MAX - 1).trimEnd()}…` : t;
}

/** The title of a new ask, as the core derives it: the given one, else the component or tag, else three words. */
export function fakeTitle(req: Pick<AskRequest, "message" | "title" | "context">): string {
  const given = typeof req.title === "string" ? cleanTitle(req.title) : "";
  if (given) return given;
  const first = req.context.selection[0];
  for (const name of [first?.comp, first?.tag]) if (name && cleanTitle(name)) return cleanTitle(name);
  return cleanTitle(req.message.trim().split(/\s+/).slice(0, 3).join(" ")) || "Ask";
}

/** An ask of the fake: its first run's id, its title, its runs and the seq of its newest event. */
interface FakeAsk {
  id: string;
  title: string;
  runs: string[];
  seq: number;
}

type Handler<K extends RouteKey> = (req: Routes[K]["req"]) => Routes[K]["res"] | Promise<Routes[K]["res"]>;

class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorBody,
  ) {
    super(body.error.message);
  }
}
const refuse = (status: number, code: ErrorBody["error"]["code"], message: string) =>
  new Refusal(status, { error: { code, message } });

/**
 * Merges a save of the prefs into the saved prefs, as the core does: a
 * field that the save leaves out keeps its value (so scheme and dock stay),
 * null or "" gives a field its default, `skills` merges per skill, and an
 * unknown dock is bottom-right. The fake checks less than the core.
 */
export function mergePrefs(saved: Prefs, p: Partial<Record<keyof Prefs, unknown>>): Prefs {
  const out: Record<string, unknown> = { ...saved };
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    if (k === "skills" && v !== null && typeof v === "object") {
      const skills: Record<string, boolean> = { ...saved.skills };
      for (const [id, on] of Object.entries(v)) {
        if (typeof on === "boolean") skills[id] = on;
        else delete skills[id];
      }
      out.skills = skills;
    } else if (v === null || v === "") {
      if (k !== "scheme") delete out[k];
    } else if (k === "dock") {
      out.dock = DOCKS.includes(v as DockAnchor) ? v : "bottom-right";
    } else {
      out[k] = v;
    }
  }
  return out as unknown as Prefs;
}

/** The fake server's state machine, apart from HTTP, so tests can drive it. */
export class FakeOnsite {
  state: ThreadState;
  prefs: Prefs = { scheme: "auto" };
  /** The project's presets. The built-in presets come first in GET presets. */
  presets: Preset[] = [{ ...FAKE_PRESET }];
  private ids = 0;
  /** The timer of each scripted run that works. */
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private changes: Array<{ id: string; kind: "keep" | "skip"; take: string; prev: TakeView["state"][] }> = [];
  /** The take count of each ask that waits. */
  private readonly counts = new Map<string, number>();
  /** The take that each ask shows, in the order of the switches, as the core's fold holds it. */
  private readonly shownByRun = new Map<string, string>();
  /** The gates that hold a scripted run, and the runs that wait at one. */
  private readonly held = new Set<string>();
  private waiting: Array<{ run: string; gate: string; go: () => void }> = [];
  /** Every ask, in the order the asks started. */
  private readonly askList: FakeAsk[] = [];
  /** The ask of each run. */
  private readonly askOfRun = new Map<string, string>();
  /** The take that a run refines: its one take is the next version of that take. */
  private readonly bases = new Map<string, string>();
  /** The number before the first new take of each run that makes new takes. */
  private readonly offsets = new Map<string, number>();
  /** The asks with news since the last push: they get the new seq. */
  private readonly touched = new Set<string>();

  constructor(
    private readonly send: <E extends WsEventName>(event: E, data: WsEvents[E]) => void,
    private readonly pace = 600,
    initial: ThreadState = emptyState(),
  ) {
    this.state = structuredClone(initial);
    // New ids come after the ids of the initial state, so a new run never takes an old run's id.
    for (const x of [...initial.entries, ...initial.comments]) {
      const n = Number(/(\d+)$/.exec(x.id)?.[1] ?? 0);
      if (n > this.ids) this.ids = n;
    }
    // The asks of the initial state; a run that no ask names is its own ask.
    for (const a of initial.asks ?? []) {
      this.askList.push({ id: a.id, title: a.title, runs: [...a.runs], seq: a.seq });
      for (const r of a.runs) this.askOfRun.set(r, a.id);
    }
    for (const e of initial.entries) {
      if (e.who !== "person" || this.askOfRun.has(e.id)) continue;
      const title = e.selection?.[0]?.comp ?? e.text.split(/\s+/).slice(0, 3).join(" ");
      this.askList.push({ id: e.id, title: title || "Ask", runs: [e.id], seq: initial.seq });
      this.askOfRun.set(e.id, e.id);
    }
    // A state from an older version has no showing: its shown take is the only one.
    const showing = initial.showing ?? (initial.shown ? [initial.shown] : []);
    for (const id of [...showing.filter((x) => x !== initial.shown), ...(initial.shown ? [initial.shown] : [])]) {
      this.shownByRun.set(this.askOf(id), id);
    }
    this.sync();
  }

  /** The ask of a run: the id of the ask's first run. */
  askOfRunId(run: string): string {
    return this.askOfRun.get(run) ?? run;
  }

  /** The ask of a take. */
  private askOf(take: string): string {
    return this.askOfRunId(this.runOf(take));
  }

  /** The ask had news: the next push gives it the new seq. */
  private touch(run: string) {
    this.touched.add(this.askOfRunId(run));
  }

  private id(prefix: string) {
    this.ids += 1;
    return `${prefix}${this.ids}`;
  }

  private now() {
    return new Date().toISOString();
  }

  private runOf(take: string) {
    return this.state.takes.find((t) => t.id === take)?.of ?? take.replace(/-\d+$/, "");
  }

  /** Shows a take for its ask; "" shows the original for the ask of `run`, or for every ask when run is unset. */
  private setShown(take: string, run?: string) {
    if (take === "") {
      if (run === undefined) {
        for (const a of this.shownByRun.keys()) this.touch(a);
        this.shownByRun.clear();
      } else {
        this.shownByRun.delete(this.askOfRunId(run));
        this.touch(run);
      }
    } else {
      const ask = this.askOf(take);
      this.shownByRun.delete(ask);
      this.shownByRun.set(ask, take);
      this.touch(ask);
    }
    this.sync();
  }

  /**
   * Puts shown, showing, covered and the asks in the state from
   * shownByRun, as the core's fold does.
   */
  private sync() {
    const open = (id: string) => this.open(id);
    const showing = this.askList.flatMap((a) => {
      const id = this.shownByRun.get(a.id);
      return id && open(id) ? [id] : [];
    });
    this.state.showing = showing;
    this.state.shown = [...this.shownByRun.values()].reverse().find(open) ?? "";
    this.state.asks = this.askList.map((a) => {
      const takes = this.state.takes.filter((t) => a.runs.includes(t.of));
      const state = a.runs.some((r) => this.state.running.includes(r))
        ? ("working" as const)
        : a.runs.some((r) => this.state.queue?.includes(r))
          ? ("waiting" as const)
          : takes.length > 0 && takes.every((t) => t.state !== "open")
            ? ("done" as const)
            : ("ready" as const);
      const shown = this.shownByRun.get(a.id);
      return {
        id: a.id,
        title: a.title,
        runs: [...a.runs],
        shown: shown && open(shown) ? shown : "",
        state,
        seq: a.seq,
      };
    });
    const files = (id: string) => this.state.takes.find((t) => t.id === id)?.files.map((f) => f.path) ?? [];
    for (const t of this.state.takes) {
      delete t.covered;
      const i = showing.indexOf(t.id);
      if (i < 0) continue;
      const covered = files(t.id).flatMap((path) => {
        const by = showing.slice(i + 1).findLast((x) => files(x).includes(path));
        return by ? [{ path, by }] : [];
      });
      if (covered.length) t.covered = covered;
    }
  }

  private push() {
    this.state.seq += 1;
    for (const a of this.askList) if (this.touched.has(a.id)) a.seq = this.state.seq;
    this.touched.clear();
    this.sync();
    this.send("onsite:state", structuredClone(this.state));
  }

  private entry(e: Omit<Entry, "at">) {
    this.state.entries.push({ ...e, at: this.now() });
  }

  readonly routes: { [K in RouteKey]: Handler<K> } = {
    "GET state": () => structuredClone(this.state),
    "POST ask": (req: AskRequest) => {
      this.asks.push({
        message: req.message,
        count: req.count,
        base: req.base,
        ...(req.ask ? { ask: req.ask } : {}),
        ...(req.title !== undefined ? { title: req.title } : {}),
      });
      const parentId = req.ask ? this.askOfRun.get(req.ask) : undefined;
      const parent = parentId === undefined ? undefined : this.askList.find((a) => a.id === parentId);
      // A run of an ask that works waits for that run, as in the core.
      const own = parent?.runs.some((r) => this.state.running.includes(r)) ?? false;
      // While every run at once works, the ask waits its turn, as in the core.
      const queued = own || this.state.running.length >= this.runsAtOnce() || (this.state.queue?.length ?? 0) > 0;
      if (queued && (this.state.queue?.length ?? 0) >= MAX_QUEUE)
        throw refuse(409, "busy", `${MAX_QUEUE} asks wait already.`);
      const run = this.id("r");
      // In an ask that shows a take, the run refines it: one take, its next version. A base in
      // the ask while the ask shows the original makes a version too.
      const shown = parent ? this.shownByRun.get(parent.id) : undefined;
      const inAsk = (id: string | undefined) => id !== undefined && this.open(id) && this.askOf(id) === parent?.id;
      const base = parent ? (inAsk(shown) ? shown : inAsk(req.base) ? req.base : undefined) : undefined;
      const count = base ? 1 : Math.max(1, Math.min(req.count ?? 1, 3));
      if (parent) parent.runs.push(run);
      else this.askList.push({ id: run, title: fakeTitle(req), runs: [run], seq: 0 });
      this.askOfRun.set(run, parent?.id ?? run);
      if (base) this.bases.set(run, base);
      this.touch(run);
      this.entry({
        id: run,
        who: "person",
        kind: count > 1 ? "takes" : "ask",
        text: req.message,
        selection: req.context.selection,
        steps: [],
        ...(count > 1 ? { count } : {}),
        ...(req.comments?.length ? { comments: req.comments } : {}),
      });
      if (queued) {
        this.state.queue = [...(this.state.queue ?? []), run];
        this.counts.set(run, count);
        this.push();
        return { run, queued: this.state.queue.length };
      }
      this.state.running = [...this.state.running, run];
      this.push();
      this.script(run, count);
      return { run };
    },
    "POST cancel": (req) => {
      if (!this.state.queue?.includes(req.run)) throw refuse(409, "not_queued", "This ask does not wait.");
      this.state.queue = this.state.queue.filter((r) => r !== req.run);
      if (!this.state.queue.length) delete this.state.queue;
      this.touch(req.run);
      this.entry({ id: req.run, who: "error", text: "You canceled this ask before it started." });
      this.push();
      return {};
    },
    "POST stop": (req) => {
      if (!this.state.running.includes(req.run)) throw refuse(409, "not_running", "This run is not working.");
      this.finish(req.run, true);
      return {};
    },
    "POST show": (req: ShowRequest) => {
      if (req.take !== "" && !this.open(req.take)) throw refuse(409, "not_open", "That take is not open.");
      const before = [...this.state.showing];
      this.setShown(req.take, req.take === "" ? req.run : undefined);
      this.push();
      // The files of the takes that started or stopped showing.
      const switched = [...before, ...this.state.showing].filter(
        (id) => !before.includes(id) || !this.state.showing.includes(id),
      );
      const files = [...new Set(switched.flatMap((id) => this.fileNames(id)))].sort();
      return { take: this.state.shown, showing: [...this.state.showing], files };
    },
    "POST keep": (req: TakeRequest) => this.change("keep", req.take),
    "POST skip": (req: TakeRequest) => this.change("skip", req.take),
    // A new run with the take's ask, on the code on disk, as in the core.
    "POST again": (req: TakeRequest) => {
      const take = this.state.takes.find((t) => t.id === req.take && t.state === "open");
      if (!take) throw refuse(409, "not_open", "That take is not open.");
      const ask = this.state.entries.find((e) => e.id === take.of && e.who === "person");
      return this.routes["POST ask"]({
        message: ask?.text || "Show me a different take on what I selected.",
        context: { selection: ask?.selection ?? [], page: PAGE },
      });
    },
    "POST undo": (req: UndoRequest): ChangeResponse => {
      const last = this.changes.at(-1);
      if (!last || last.id !== req.change)
        throw refuse(409, "not_newest", "Only the newest keep or skip can be undone.");
      this.changes.pop();
      this.state.takes.forEach((t, i) => {
        t.state = last.prev[i] ?? t.state;
      });
      const id = this.id("c");
      for (const e of this.state.entries) if (e.id === last.id) e.undone = true;
      this.entry({ id, who: "agent", kind: "undo", text: "Undone.", undoes: last.id });
      this.push();
      return { change: id, files: [] };
    },
    "POST comment": (req: CommentRequest) => {
      const id = this.id("m");
      const [file = "", line = "0"] = req.stamp.src.split(":");
      const c: CommentView = {
        id,
        at: this.now(),
        text: req.text,
        stamp: req.stamp,
        file,
        line: Number(line),
        take: this.state.shown,
        resolved: false,
      };
      const no = this.state.takes.find((t) => t.id === this.state.shown)?.no;
      if (no) c.takeNo = no;
      this.state.comments.push(c);
      this.push();
      return { id };
    },
    "POST resolve": (req: ResolveRequest) => {
      const c = this.state.comments.find((x) => x.id === req.id);
      if (!c) throw refuse(404, "not_found", "No such comment.");
      c.resolved = req.resolved;
      this.push();
      return {};
    },
    "GET marks": (): AltMarks => {
      const open = this.state.takes.filter((t) => t.state === "open").map((t) => t.id);
      if (open.length === 0) return { shown: this.state.shown, groups: [] };
      return {
        shown: this.state.shown,
        groups: [
          { takes: open, stamps: [PAGE_STAMPS.budget], selectors: [] },
          { takes: open.slice(0, 1), stamps: [PAGE_STAMPS.title], selectors: [".card h3"] },
        ],
      };
    },
    "GET changes": (): ChangesView => {
      const open = this.state.takes.filter((t) => t.state === "open");
      const open_comments = this.state.comments.filter((c) => !c.resolved);
      const take = (t: TakeView, added: number, removed: number) => ({ take: t.id, no: t.no, added, removed });
      if (open.length === 0) return { groups: [], comments: open_comments.map((c) => c.id) };
      return {
        groups: [
          {
            kind: "pages",
            files: [
              {
                path: "src/pages/Projects.tsx",
                kind: "pages",
                status: "changed",
                takes: open.slice(0, 1).map((t) => take(t, 4, 1)),
                comps: ["Projects"],
                comments: open_comments.filter((c) => c.file === "src/pages/Projects.tsx").map((c) => c.id),
              },
            ],
          },
          {
            kind: "components",
            files: [
              {
                path: "src/components/ProjectCard.tsx",
                kind: "components",
                status: "changed",
                takes: open.map((t) => take(t, 12 + t.no, 3)),
                comps: ["ProjectCard"],
                comments: open_comments.filter((c) => c.file === "src/components/ProjectCard.tsx").map((c) => c.id),
              },
            ],
          },
          {
            kind: "styles",
            files: [
              {
                path: "src/styles.css",
                kind: "styles",
                status: "changed",
                takes: open.map((t) => take(t, 18, 0)),
                comps: [],
                comments: [],
              },
            ],
          },
        ],
        comments: open_comments
          .filter((c) => !["src/pages/Projects.tsx", "src/components/ProjectCard.tsx"].includes(c.file))
          .map((c) => c.id),
      };
    },
    "GET diff": (req): DiffResponse => ({
      take: req.take,
      path: req.path,
      diff: [
        `--- a/${req.path}`,
        `+++ b/${req.path}`,
        "@@ -18,6 +18,12 @@",
        '       <div className="card-meta">',
        "-        <span>{budget}</span>",
        '+        <div className="budget-bar" aria-label="Budget used">',
        // biome-ignore lint/suspicious/noTemplateCurlyInString: the line is JSX source in a diff, not a template.
        "+          <span style={{ width: `${pct}%` }} />",
        "+        </div>",
        '+        <span className="budget-left">{left} left</span>',
        "       </div>",
      ].join("\n"),
      added: 4,
      removed: 1,
    }),
    "POST export": (req: ExportRequest): ExportResponse => {
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
      const markdown = [
        "# Build this change",
        "",
        "Fake export from the overlay's dev server.",
        "",
        `Takes: ${req.takes.join(", ") || "none"}`,
        `Comments: ${(req.comments ?? []).join(", ") || "none"}`,
      ].join("\n");
      const filename = `onsite-export-${stamp}.md`;
      return req.save ? { markdown, filename, path: `.onsite/exports/${filename}` } : { markdown, filename };
    },
    "GET prefs": () => this.prefs,
    "POST prefs": (p: Prefs) => {
      this.prefs = mergePrefs(this.prefs, p);
      // More runs at once may start the asks that wait.
      if (this.state.queue?.length && this.state.running.length < this.runsAtOnce()) this.startNext();
      return this.prefs;
    },
    "GET info": (): InfoResponse => ({
      version: "0.1.0",
      src: ["src"],
      model: this.prefs.model || FAKE_PLUGIN_MODEL,
      pluginModel: FAKE_PLUGIN_MODEL,
    }),
    "GET skills": () => ({
      skills: FAKE_SKILLS.map((s) => ({ ...s, enabled: this.prefs.skills?.[s.id] ?? s.source === "project" })),
    }),
    "GET presets": () => ({ presets: [...BUILTIN_PRESETS, ...this.presets].map((p) => ({ ...p })) }),
    "POST preset": (req: PresetRequest): Preset => {
      if (req.id && BUILTIN_PRESETS.some((p) => p.id === req.id)) {
        throw refuse(400, "bad_request", "A built-in preset cannot change; save a copy under a new name.");
      }
      const name = typeof req.name === "string" ? req.name.trim() : "";
      const message = typeof req.message === "string" ? req.message.trim() : "";
      if (name.length < 1 || name.length > 60)
        throw refuse(400, "bad_request", "A preset needs a name of 1 to 60 characters.");
      if (message.length < 1 || message.length > 4000) {
        throw refuse(400, "bad_request", "A preset needs a message of 1 to 4000 characters.");
      }
      if (req.count !== undefined && (!Number.isInteger(req.count) || req.count < 1 || req.count > MAX_TAKES)) {
        throw refuse(400, "bad_request", `A preset's count must be 1 to ${MAX_TAKES}.`);
      }
      const preset: Preset = { id: req.id || this.id("p"), name, message, source: "project" };
      if (req.count !== undefined) preset.count = req.count;
      const i = this.presets.findIndex((p) => p.id === req.id);
      if (req.id && i < 0) throw refuse(404, "not_found", "No such preset.");
      if (i >= 0) this.presets[i] = preset;
      else this.presets.push(preset);
      return { ...preset };
    },
    "POST delete-preset": (req) => {
      if (BUILTIN_PRESETS.some((p) => p.id === req.id)) {
        throw refuse(400, "bad_request", "A built-in preset cannot be deleted.");
      }
      const i = this.presets.findIndex((p) => p.id === req.id);
      if (i < 0) throw refuse(404, "not_found", "No such preset.");
      this.presets.splice(i, 1);
      return {};
    },
    // The person moved an option of a take: the core would rewrite the value in the take's file.
    "POST option": (req: OptionRequest): OptionResponse => {
      this.moves.push({ ...req });
      const take = this.state.takes.find((t) => t.id === req.take && t.state === "open");
      if (!take) throw refuse(409, "not_open", "That take is not open.");
      const o = take.options?.find((x) => x.id === req.option);
      if (!o) throw refuse(404, "not_found", `Take ${take.no} has no option ${req.option}.`);
      const ok =
        o.kind === "choice"
          ? o.values.some((v) => v.value === req.value)
          : typeof req.value === "number" && req.value >= o.min && req.value <= o.max;
      if (!ok) throw refuse(400, "bad_request", "That value is not one of the option's values.");
      take.options = take.options!.map((x) => (x.id === o.id ? { ...x, value: req.value } : x));
      this.push();
      return { value: req.value, path: o.path };
    },
    // The fake server asks for no look; it keeps each answer that comes.
    "POST look": (req: LookRequest) => {
      this.looks.push(req);
      return {};
    },
  };

  /** Each option move that the overlay sent, in order. */
  readonly moves: OptionRequest[] = [];
  /** Each look answer that the overlay sent, in order. */
  readonly looks: LookRequest[] = [];
  /** Each ask that the overlay sent: its message, count, base, ask and title, in order. */
  readonly asks: Array<Pick<AskRequest, "message" | "count" | "base" | "ask" | "title">> = [];

  /**
   * The number, version and line of a new take n of a run, as the core's
   * fold places it. A run that refines a take of its own ask makes that
   * take's next version; any other run numbers its takes after the ask's
   * last take.
   */
  private place(take: string, run: string, n: number): Pick<TakeView, "no" | "version" | "line"> {
    const ask = this.askOfRunId(run);
    const base = this.state.takes.find((t) => t.id === this.bases.get(run));
    if (base) {
      const newest = Math.max(0, ...this.state.takes.filter((t) => t.line === base.line).map((t) => t.version));
      return { no: base.no, version: newest + 1, line: base.line };
    }
    let off = this.offsets.get(run);
    if (off === undefined) {
      off = Math.max(0, ...this.state.takes.filter((t) => t.of !== run && this.askOf(t.id) === ask).map((t) => t.no));
      this.offsets.set(run, off);
    }
    return { no: off + n, version: 1, line: take };
  }

  /** True when a take is ready, by the core's rule (takeReady): noted, or its run no longer works. */
  private ready(t: TakeView) {
    return !this.state.running.includes(t.of) || t.note !== undefined;
  }

  /** The runs that work at once, from the prefs, as in the core. */
  private runsAtOnce(): number {
    const n = this.prefs.runsAtOnce;
    return typeof n === "number" && n >= 1 && n <= MAX_RUNNING ? n : DEFAULT_RUNS_AT_ONCE;
  }

  private open(take: string) {
    return this.state.takes.some((t) => t.id === take && t.state === "open");
  }

  private fileNames(take: string) {
    return this.state.takes.find((t) => t.id === take)?.files.map((f) => f.path) ?? [];
  }

  /**
   * A keep or a skip. While the take's run works, only a ready take: a keep
   * stops the run first; a skip lets the run go on, and the ask shows its
   * next ready take, as in the core.
   */
  private change(kind: "keep" | "skip", takeId: string): ChangeResponse {
    const take = this.state.takes.find((t) => t.id === takeId && t.state === "open");
    if (!take) throw refuse(409, "not_open", "That take is not open.");
    const working = this.state.running.includes(take.of);
    if (working && !this.ready(take)) {
      throw refuse(409, "busy", "The agent still writes this take; wait until it is done, or stop the run.");
    }
    const ask = this.askOf(takeId);
    if (kind === "keep")
      for (const r of this.state.running.filter((x) => this.askOfRunId(x) === ask)) this.finish(r, true);
    const shown = this.shownByRun.get(ask) === takeId;
    const out = this.record(kind, take);
    if (working && kind === "skip" && shown) {
      const ready = this.state.takes
        .filter((t) => this.askOf(t.id) === ask && t.state === "open" && this.ready(t))
        .sort((a, b) => a.no - b.no);
      const next = ready.find((t) => t.no > take.no) ?? ready[0];
      if (next) {
        this.setShown(next.id);
        this.push();
      }
    }
    return out;
  }

  private record(kind: "keep" | "skip", take: TakeView): ChangeResponse {
    const takeId = take.id;
    const id = this.id("c");
    this.changes.push({ id, kind, take: takeId, prev: this.state.takes.map((t) => t.state) });
    const ask = this.askOf(takeId);
    take.state = kind === "keep" ? "kept" : "skipped";
    // A keep sets aside the other takes and versions of its ask; other asks keep theirs.
    // A skip drops the take's whole line: every open version of it.
    for (const t of this.state.takes) {
      if (t.state !== "open" || this.askOf(t.id) !== ask) continue;
      if (kind === "keep") t.state = "aside";
      else if (t.line === take.line) t.state = "skipped";
    }
    this.touch(ask);
    const shownGone = !this.open(this.shownByRun.get(ask) ?? "");
    if (kind === "keep" || shownGone) this.setShown("", ask);
    const files = kind === "keep" ? take.files : [];
    this.entry({ id, who: "agent", kind, text: kind === "keep" ? "Kept." : "Skipped.", files, take: take.no });
    this.push();
    return { change: id, files };
  }

  /** A scripted run: reads, text, writes with flashes, then the reply. */
  private script(run: string, count: number) {
    const person = () => this.state.entries.find((e) => e.id === run && e.who === "person");
    const takeIds = Array.from({ length: count }, (_, i) => `${run}-${i + 1}`);
    let text = "";
    // The take names so far, as the core reads them from the reply.
    let labels: string[] = [];
    // What the run does now (LiveReply.step), and when data last came.
    let step: LiveStep | undefined;
    const dataAt = () => this.now();
    const say = (t: string) => {
      text += t;
      const at = dataAt();
      const live = { run, text, ...(labels.length ? { labels } : {}), ...(step ? { step } : {}), dataAt: at };
      this.state.live = [...(this.state.live ?? []).filter((l) => l.run !== run), live];
      this.send("onsite:text", { run, text, ...(step ? { step } : {}), dataAt: at });
    };
    // The agent streams the input of a write before the write lands: the step line says what it writes.
    const streams = (n: number, path: string, chars: number) => {
      const no = this.place(takeIds[n - 1]!, run, n).no;
      step = { type: "writing", tool: "src_edit", path, take: no, chars };
      say("");
    };
    const name = () => {
      labels = FAKE_LABELS.slice(0, count);
      say(`${labels.map((l, i) => `Take ${i + 1}: ${l}`).join("\n")}\n\n`);
      this.push();
    };
    const write = (n: number, path: string, from: number, to: number, stamp: string) => {
      const id = takeIds[n - 1]!;
      let take = this.state.takes.find((t) => t.id === id);
      // The core refuses a write into a take that the person skipped.
      if (take && take.state !== "open") return;
      if (!take) {
        take = { id, of: run, state: "open", files: [], ...this.place(id, run, n) };
        this.state.takes.push(take);
        // The run's first take shows for its ask; the other asks keep what they show.
        // With Show changes "end", the run's end shows it, as in the core.
        if (n === 1 && this.prefs.showChanges !== "end") this.setShown(id);
      }
      this.touch(run);
      // The write landed: the log shows it, and the live step is gone, as in the core.
      step = undefined;
      for (const l of this.state.live ?? []) if (l.run === run) delete l.step;
      const f = take.files.find((x) => x.path === path);
      if (f) f.added += to - from + 1;
      else take.files.push({ path, status: "changed", added: to - from + 1, removed: 1 });
      person()?.steps?.push({ tool: "src_edit", path, take: take.no, from, to });
      this.push();
      if (this.state.showing.includes(id)) {
        this.send("onsite:flash", { take: id, path, from, to, marks: { stamps: [stamp], selectors: [] } });
      }
    };
    // The note of each take, as the agent leaves it with take_note after the take's writes.
    const note = (n: number) => {
      const take = this.state.takes.find((t) => t.id === takeIds[n - 1]);
      if (take?.state !== "open") return;
      const i = (take.no - 1) % FAKE_CARDS.length;
      take.note = FAKE_NOTES[i];
      // The note card, and take 1's options. A later version says which it is.
      const card = structuredClone(FAKE_CARDS[i]!);
      if (take.version > 1) card.title = `${card.title}, version ${take.version}`;
      take.card = card;
      if (take.no === 1) take.options = structuredClone([...FAKE_OPTIONS]);
      this.touch(run);
      this.push();
    };
    // A string is a gate: a test can hold the run there (hold, release).
    const plan: Array<(() => void) | string> = [
      () => {
        person()?.steps?.push({ tool: "src_read", path: "src/components/ProjectCard.tsx" });
        this.push();
      },
      // The agent names its takes before it writes them: the bar's tags take the names.
      ...(count > 1 ? [name] : []),
      "after-read",
      () => say("I'll make the budget easier to read: "),
      () => {
        person()?.steps?.push({ tool: "src_list", path: "src" });
        this.push();
      },
      () => say("a bar that fills as the budget is used, "),
      () => streams(1, "src/components/ProjectCard.tsx", 3200),
      "writing-1",
      () => write(1, "src/components/ProjectCard.tsx", 21, 27, PAGE_STAMPS.budget),
      () => say("and the amount left next to it."),
      () => write(1, "src/styles.css", 186, 203, PAGE_STAMPS.card),
      () => note(1),
      "after-1",
      ...(count > 1
        ? [
            () => write(2, "src/components/ProjectCard.tsx", 20, 31, PAGE_STAMPS.budget),
            () => write(2, "src/styles.css", 186, 210, PAGE_STAMPS.card),
            () => note(2),
            "after-2",
          ]
        : []),
      ...(count > 2 ? [() => write(3, "src/pages/Projects.tsx", 14, 16, PAGE_STAMPS.title), () => note(3)] : []),
      () => this.finish(run, false),
    ];
    const next = (i: number) => {
      this.timers.set(
        run,
        setTimeout(() => {
          if (!this.state.running.includes(run)) return;
          const step = plan[i];
          if (typeof step === "string" && this.held.has(step)) {
            this.waiting.push({ run, gate: step, go: () => next(i + 1) });
            return;
          }
          if (typeof step === "function") {
            this.touch(run);
            step();
          }
          if (i + 1 < plan.length) next(i + 1);
        }, this.pace),
      );
    };
    next(0);
  }

  /**
   * Holds the scripted runs at a gate: "after-read" after the
   * first read, "writing-1" while the agent streams the input of take 1's
   * first write, "after-1" once take 1 is noted, "after-2" once take 2 is
   * noted. A run that reaches it waits until release.
   */
  hold(gate: string) {
    this.held.add(gate);
  }

  /** Lets the runs pass a gate again; each run that waits there goes on. */
  release(gate: string) {
    this.held.delete(gate);
    const go = this.waiting.filter((w) => w.gate === gate);
    this.waiting = this.waiting.filter((w) => w.gate !== gate);
    for (const w of go) w.go();
  }

  /** True while a scripted run waits at this gate. */
  waitsAt(gate: string): boolean {
    return this.waiting.some((w) => w.gate === gate);
  }

  private finish(run: string, stopped: boolean) {
    clearTimeout(this.timers.get(run));
    this.timers.delete(run);
    this.waiting = this.waiting.filter((w) => w.run !== run);
    const made = this.state.takes.filter((t) => t.of === run);
    if (stopped) for (const t of made) t.stopped = true;
    // Show changes "end": the run's end shows its first take, as in the core.
    const first = made.find((t) => t.no === Math.min(...made.map((x) => x.no)));
    if (this.prefs.showChanges === "end" && first?.state === "open") this.setShown(first.id);
    if (made.length > 1) {
      for (const t of made) t.label = FAKE_LABELS[(t.no - 1) % FAKE_LABELS.length];
    }
    this.touch(run);
    let text = this.state.live?.find((l) => l.run === run)?.text ?? "";
    if (stopped && !text) {
      text = made.length === 0 ? "Stopped before any change." : "Stopped. The take keeps what was written.";
    }
    const reply: Entry = {
      id: run,
      at: this.now(),
      who: "agent",
      kind: made.length > 1 ? "takes" : "ask",
      text,
      takes: made.map((t) => t.no),
      costUSD: 0.06,
    };
    if (made.length === 1 && made[0]) reply.files = made[0].files;
    if (stopped) reply.stopped = true;
    this.state.entries.push(reply);
    this.state.running = this.state.running.filter((r) => r !== run);
    const live = (this.state.live ?? []).filter((l) => l.run !== run);
    if (live.length) this.state.live = live;
    else delete this.state.live;
    this.startNext();
  }

  /**
   * Starts the asks that wait while runs are free, first in, first out, as
   * in the core: a run of an ask that works waits until that run ends.
   */
  private startNext() {
    const started: string[] = [];
    const works = (run: string) => this.state.running.some((r) => this.askOfRunId(r) === this.askOfRunId(run));
    for (;;) {
      if (this.state.running.length >= this.runsAtOnce()) break;
      const next = this.state.queue?.find((r) => !works(r));
      if (!next) break;
      this.state.queue = this.state.queue!.filter((r) => r !== next);
      if (!this.state.queue.length) delete this.state.queue;
      this.state.running = [...this.state.running, next];
      this.touch(next);
      started.push(next);
    }
    this.push();
    for (const run of started) this.script(run, this.counts.get(run) ?? 1);
  }

  close() {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }

  /**
   * Answers one request as the HTTP middleware does: `path` is the part
   * after /__onsite/, `input` the query parameters of a GET or the body of
   * a POST.
   */
  async handle(method: string, path: string, input: unknown): Promise<{ status: number; body: unknown }> {
    const key = `${method} ${path}` as RouteKey;
    const handler = this.routes[key] as Handler<RouteKey> | undefined;
    if (!handler) return { status: 404, body: { error: { code: "not_found", message: `no route ${key}` } } };
    try {
      return { status: 200, body: await handler(input as never) };
    } catch (e) {
      if (e instanceof Refusal) return { status: e.status, body: e.body };
      return { status: 500, body: { error: { code: "internal", message: (e as Error).message } } };
    }
  }
}

/** A fetch that answers /__onsite/ requests from a FakeOnsite, for tests in happy-dom. */
export function fakeFetch(fake: FakeOnsite): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    const body = method === "GET" ? Object.fromEntries(url.searchParams) : JSON.parse(String(init?.body ?? "{}"));
    const out = await fake.handle(method, url.pathname.slice("/__onsite/".length), body);
    return new Response(JSON.stringify(out.body), {
      status: out.status,
      headers: { "Content-Type": "application/json" },
    });
  };
}

/** A stand-in for Vite's hot context: `emit` plays an event to the listeners. */
export class FakeHot {
  private readonly listeners = new Map<string, Array<(data: unknown) => void>>();
  on(event: string, cb: (data: unknown) => void) {
    const list = this.listeners.get(event) ?? [];
    list.push(cb);
    this.listeners.set(event, list);
  }
  emit(event: string, data?: unknown) {
    for (const cb of this.listeners.get(event) ?? []) cb(data);
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let s = "";
    req.setEncoding("utf8");
    req.on("data", (c: string) => {
      s += c;
    });
    req.on("end", () => resolve(s));
    req.on("error", reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

/** The fake server as a Vite plugin. */
export function fakeOnsite(opts: FakeServerOptions): Plugin {
  let fake: FakeOnsite | null = null;
  return {
    name: "onsite-fake-server",
    apply: "serve",
    resolveId(id) {
      return id === "/__onsite/overlay.js" ? opts.entry : null;
    },
    configureServer(server: ViteDevServer) {
      fake = new FakeOnsite(
        (event, data) => {
          // The real plugin sends a flash after Vite's HMR update of the write.
          // The fake has no module to update: an empty update makes Vite's
          // client fire vite:afterUpdate, so the overlay flashes at once.
          if (event === "onsite:flash") server.ws.send({ type: "update", updates: [] });
          // The cast: Vite types custom events through its own CustomEventMap.
          server.ws.send(event as string, data as never);
        },
        opts.pace,
        opts.initial,
      );
      server.httpServer?.on("close", () => fake?.close());
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? "/", "http://x");
        if (!url.pathname.startsWith("/__onsite/") || url.pathname === "/__onsite/overlay.js") return next();
        void (async () => {
          try {
            const input =
              req.method === "GET" ? Object.fromEntries(url.searchParams) : JSON.parse((await readBody(req)) || "{}");
            const out = await fake!.handle(req.method ?? "GET", url.pathname.slice("/__onsite/".length), input);
            json(res, out.status, out.body);
          } catch (e) {
            json(res, 400, { error: { code: "bad_request", message: (e as Error).message } });
          }
        })();
      });
    },
  };
}
