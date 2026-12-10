// The contracts of Onsite: the types that the server, the agent and the
// overlay share. This file holds types and constants only, no logic.
//
// Owner: the lead. A stream that needs a change asks the lead, who changes
// it on main and tells every stream to merge main (AGENTS.md).

// ─── Names ──────────────────────────────────────────────────────────────

/** The ID of a run: one ask of the person and the agent's work on it. */
export type RunId = string;
/** The ID of a take: `${RunId}-${n}`, known when the run starts. */
export type TakeId = string;
/** The ID of a keep, a skip or an undo. */
export type ChangeId = string;
/** The ID of a comment. */
export type CommentId = string;
/** The ID of a look: one set of pictures of the page, for the agent. */
export type LookId = string;

/** The attribute that the stamp puts on each host JSX element: `"<file>:<line>:<col>"`, file relative to the Vite root. */
export const SRC_ATTR = "data-onsite-src";
/** The attribute that names the nearest enclosing component of a stamped element. */
export const COMP_ATTR = "data-onsite-comp";

/** Every request from the page goes under this path. */
export const ROUTE_PREFIX = "/__onsite/";
/** The path of the overlay's one bundled browser file. */
export const OVERLAY_PATH = "/__onsite/overlay.js";
/**
 * The path of the side-by-side page: Onsite's own page, with the app in a
 * frame and the chat beside it. Its query `path` names the app's page,
 * such as `/__onsite/studio?path=/projects`. A top-level GET from the
 * page's own origin, or a typed URL, opens it.
 */
export const STUDIO_PATH = "/__onsite/studio";
/** The attribute on the side-by-side page's `<html>`: the overlay script there draws the studio. */
export const STUDIO_ATTR = "data-onsite-studio";

/** The most takes one run makes. */
export const MAX_TAKES = 3;
/** The most asks that wait in the queue while runs work. */
export const MAX_QUEUE = 3;
/** The most runs that work at once. Prefs.runsAtOnce picks 1 to this; the default is 2. */
export const MAX_RUNNING = 3;
/** The runs that work at once when the prefs do not say. */
export const DEFAULT_RUNS_AT_ONCE = 2;
/** The longest title of an ask, in characters. */
export const ASK_TITLE_MAX = 32;
/** The largest source file the tools read or write, in bytes. */
export const MAX_FILE = 256 * 1024;
/** The tool calls a run may make for each take it asks for: a run of n takes makes at most n × this many. */
export const CALLS_PER_TAKE = 200;
/** The time a run may take for each take it asks for, in milliseconds: a run of n takes ends after n × this. */
export const TIME_PER_TAKE_MS = 30 * 60 * 1000;
/** The longest title of a take's note card, in characters. */
export const NOTE_TITLE_MAX = 60;
/** The longest "why" line of a take's note card, in characters. */
export const NOTE_WHY_MAX = 160;
/** The longest point of a take's note card, in characters. */
export const NOTE_POINT_MAX = 100;
/** The fewest and the most points of a take's note card. */
export const NOTE_POINTS_MIN = 2;
export const NOTE_POINTS_MAX = 4;
/** The most options of one take. */
export const MAX_OPTIONS = 4;
/**
 * The mark in the name of a temporary file of an atomic write:
 * `<dir>/.<name>.onsite-tmp-<random>`, renamed over `<dir>/<name>`. The
 * plugin tells Vite's watcher to ignore these files.
 */
export const TMP_MARK = ".onsite-tmp-";

// ─── Looks: pictures of the page for the agent ─────────────────────────

/** How long the core waits for a page to answer a look, in milliseconds. */
export const LOOK_WAIT_MS = 15_000;
/** The most selected elements that one look draws close up. */
export const LOOK_ELEMENTS_MAX = 3;
/** The widest picture of a look, in pixels. */
export const LOOK_MAX_W = 1600;
/** The JPEG quality of a look's pictures, 0 to 1. */
export const LOOK_QUALITY = 0.8;
/** The largest picture of a look, in bytes. */
export const LOOK_FILE_MAX = 4 * 1024 * 1024;
/**
 * The path under which the plugin serves a look's picture files, from
 * `.onsite/looks/`: `${LOOK_FILES_PATH}<file>`. A GET, same-origin, as
 * every route.
 */
export const LOOK_FILES_PATH = "/__onsite/looks/";

/** One picture of a look, saved in `.onsite/looks/`. */
export interface LookShot {
  /** The file name in `.onsite/looks/`, such as `"l1a2b3c4d-page.jpg"`. */
  file: string;
  /** The window as the person sees it, or a close-up of one selected element. */
  kind: "page" | "element";
  /** The stamp of the element of a close-up. */
  stamp?: string;
  /** The picture's size in pixels. */
  w: number;
  h: number;
  /** The file's size in bytes. */
  bytes: number;
}

/** A part of the page that the overlay could not draw: it shows as a box marked "not drawn". */
export type NotDrawn = "image" | "video" | "canvas" | "frame";

/** One picture that the overlay sends: a JPEG as a data URL, with its size in pixels. */
export interface LookImage {
  /** `data:image/jpeg;base64,…`. */
  data: string;
  w: number;
  h: number;
}

/**
 * The overlay's answer to a look (`POST look`). The first tab that
 * answers wins. A hidden tab answers `skipped` with no picture.
 */
export interface LookRequest {
  id: LookId;
  /** The window, with the selected elements outlined in orange. Absent when skipped. */
  page?: LookImage;
  /** A close-up at 2× of each selected element that the page has now, up to LOOK_ELEMENTS_MAX. */
  elements?: Array<LookImage & { stamp: string }>;
  /** The window's size in CSS pixels. */
  viewport?: { w: number; h: number };
  /** The parts that the pictures show as boxes marked "not drawn". */
  notDrawn?: NotDrawn[];
  /**
   * The tab did not take the pictures. "hidden": the tab is hidden.
   * "studio": the side-by-side page, whose frame holds the app and answers.
   */
  skipped?: "hidden" | "studio";
}

/** A picture for the model: base64 data with its media type. */
export interface ToolImage {
  /** Base64, without a `data:` prefix. */
  data: string;
  mediaType: "image/jpeg" | "image/png";
}

/**
 * A look as the agent gets it: a plain text about the pictures, and the
 * pictures, page first. With no picture, the text says why.
 */
export interface AgentLook {
  id: LookId;
  text: string;
  images: ToolImage[];
}

// ─── Page context (the overlay sends it with each ask and comment) ─────

/** A stamped element: where its opening tag is in the source. */
export interface Stamp {
  /** `"<file>:<line>:<col>"`, such as `"src/components/Card.tsx:12:5"`. */
  src: string;
  /** The nearest enclosing component, such as `"Card"`. */
  comp?: string;
}

/** The props of one component around a selected element, read from the React fiber. */
export interface ComponentProps {
  comp: string;
  /** The component's source stamp, when React knows it. */
  src?: string;
  /** JSON of the props: no functions, no elements, no cycles. At most PROPS_CAP bytes. */
  json: string;
  /** True when the JSON was cut to the cap. */
  cut: boolean;
}

/** The cap of one component's props JSON, in bytes. */
export const PROPS_CAP = 2048;

/** One element that the person selected in the page. */
export interface Selection extends Stamp {
  /** The tag name, lower case, such as `"button"`. */
  tag?: string;
  /** The element's outer HTML, cut to SELECTION_HTML_CAP characters. */
  html?: string;
  /** The element's size in CSS pixels. */
  w?: number;
  h?: number;
  /** The props of its nearest components, innermost first. */
  props?: ComponentProps[];
}

/** The cap of a selection's outer HTML, in characters. */
export const SELECTION_HTML_CAP = 1500;

/** The page as the person sees it, taken in their browser, so it works behind a login. */
export interface PageSnapshot {
  /** `location.pathname + location.search + location.hash`. */
  route: string;
  title: string;
  viewport: { w: number; h: number };
  /** The page's scheme as the overlay detects it (not the overlay's pinned scheme). */
  scheme: Scheme;
  /** A text outline of the visible page: headings, landmarks, buttons, links, repeated items with counts ("table: 24 rows"). */
  outline: string;
  /** The visible text, cut to SNAPSHOT_TEXT_CAP bytes. */
  text: string;
  /** True when the outline or the text was cut. */
  cut: boolean;
}

/** The cap of a snapshot's visible text, in bytes. */
export const SNAPSHOT_TEXT_CAP = 8 * 1024;

/** What the overlay sends with an ask or a comment. All of it is untrusted and fenced in every prompt. */
export interface PageContext {
  selection: Selection[];
  page: PageSnapshot;
}

export type Scheme = "dark" | "light";
/** The person's scheme choice for the overlay. Auto follows the page. */
export type SchemePref = "auto" | Scheme;

// ─── Files and takes ───────────────────────────────────────────────────

/** One file of a take or a change: its contents before and after; null when the file does not exist. */
export interface FileChange {
  /** Relative to the Vite root, with forward slashes, such as `"src/App.tsx"`. */
  path: string;
  before: string | null;
  after: string | null;
}

/**
 * Lines from 1, both ends included. When from > to, the write only
 * removed lines, at the point before line `from`.
 */
export interface LineRange {
  from: number;
  to: number;
}

/** One write of the agent into a take: the file and the lines of the new version that it changed. */
export interface Write extends LineRange {
  path: string;
}

/** A take: a set of file overlays. Nothing of it is on disk until the person keeps it. */
export interface Take {
  id: TakeId;
  /** The take's number within its run, from 1. TakeView.no is its number within its ask. */
  n: number;
  /** The take it started from, when the ask refined a shown take. Its files are in this take too. */
  base?: TakeId;
  /** The files that differ from the disk, in the order the run first touched them. */
  files: FileChange[];
  writes: Write[];
}

export type TakeState = "open" | "kept" | "skipped" | "aside";

/**
 * The note card of a take: the idea in a few plain words, for a
 * designer. The take_note tool checked and cleaned each field. Agent text:
 * show it as text only. A point may hold `**bold**` for a lead word.
 */
export interface NoteCard {
  /** A short name for the idea, at most NOTE_TITLE_MAX characters. */
  title: string;
  /** One sentence on why it helps, at most NOTE_WHY_MAX characters. */
  why: string;
  /** NOTE_POINTS_MIN to NOTE_POINTS_MAX short points on what changed. */
  points: string[];
}

/** One value of a choice option: the text in the code, and its name in the card. */
export interface ChoiceValue {
  value: string;
  label: string;
}

/**
 * An option of a take: one value in the take's own files
 * that the person can move from the card. The value sits right before a
 * marker comment, `/* onsite:<id> *\/`. A choice has 2 to 4 labelled
 * values; a range has a min, a max, a step and a unit.
 */
export type OptionSpec =
  | { id: string; label: string; kind: "choice"; values: ChoiceValue[]; default: string }
  | { id: string; label: string; kind: "range"; min: number; max: number; step: number; unit: string; default: number };

/** The value of an option: a choice's value, or a range's number. */
export type OptionValue = string | number;

/** An option of a take, with the file that holds its marker. */
export type TakeOption = OptionSpec & { path: string };

/** An option as the overlay shows it: with the value in the take's file now. */
export type OptionView = TakeOption & { value: OptionValue };

/** Lines added and removed in one file, as the overlay shows them. */
export interface FileStat {
  path: string;
  status: "added" | "changed" | "deleted";
  added: number;
  removed: number;
}

// ─── The log (.onsite/log.jsonl) ───────────────────────────────────────
//
// One JSON object per line, appended and fsynced. The state is the fold of
// the log. Text deltas of the agent are not stored: the final reply is in
// `took`, and the reply so far lives in memory (ThreadState.live).

/** The kind of an ask: one take, or 2 or 3 takes. */
export type AskKind = "ask" | "takes";
/** The kind of a change. */
export type ChangeKind = "keep" | "skip" | "undo";

export interface Usage {
  /**
   * The cost that the Agent SDK reported. Absent when it gave none, such
   * as for a run that stopped before the SDK's result. An older log holds
   * 0 for a stopped run: read that as unknown too.
   */
  costUSD?: number;
  inputTokens?: number;
  outputTokens?: number;
  turns?: number;
  durationMs?: number;
}

/** The payloads of the log's events, by type. */
export interface LogPayloads {
  /** The person's ask: a run starts. */
  asked: {
    id: RunId;
    kind: AskKind;
    message: string;
    /** 1 to MAX_TAKES. */
    count: number;
    /**
     * The ask that this run continues: the id of the ask's first run.
     * Absent: the run starts a new ask, whose id is the run's id. Every
     * run of an older log is its own ask.
     */
    ask?: RunId;
    /**
     * The ask's short name, such as "Budget": plain untrusted text of at
     * most ASK_TITLE_MAX characters. Only the first run of an ask has it.
     * Absent in an older log: the fold derives it as the core does.
     */
    title?: string;
    /**
     * The take that the new takes start from: an ask sent while a take shows refines it.
     * When it is a take of this run's own ask, the run makes the next version of it.
     */
    base?: TakeId;
    context: PageContext;
    /** Comments sent with the ask. */
    comments?: CommentId[];
    /** The design base the run follows, from the prefs when the person asked. Unset: Off. */
    designBase?: DesignBase;
  };
  /** One read or list of the agent. It changes no take. */
  step: { run: RunId; tool: "src_list" | "src_read"; path: string };
  /** One write of the agent into a take, logged before it lands, so a take survives a crash. */
  wrote: {
    run: RunId;
    take: TakeId;
    n: number;
    path: string;
    /** The file on disk when the run first touched it; null when it did not exist. */
    before: string | null;
    /** The take's whole file after the write. */
    content: string;
    from: number;
    to: number;
  };
  /**
   * The agent's note on a take: the idea and why it helps, in plain words
   *. The take_note tool checked and cleaned the text. A later note
   * for the same take replaces it. A note may come before the take's
   * first write; it applies once the take exists.
   */
  noted: {
    run: RunId;
    take: TakeId;
    n: number;
    /** The plain note: the card's why line. */
    text: string;
    /** The note card. Absent in an older log. */
    card?: NoteCard;
    /** The take's options. A later note replaces them too. */
    options?: TakeOption[];
  };
  /**
   * The person moved an option in the card: Onsite rewrote the
   * option's value in the take's file. The write is the person's, not the
   * agent's: it adds no step to the run.
   */
  tuned: {
    take: TakeId;
    option: string;
    value: OptionValue;
    path: string;
    /** The take's whole file after the write. */
    content: string;
  };
  /** The end of a run that ran to its end or was stopped. */
  took: {
    id: RunId;
    reply: string;
    usage?: Usage;
    takeIds: TakeId[];
    /** The person stopped the run; the takes hold what was written until then. */
    stopped?: boolean;
  };
  /** The end of a run with an error. */
  failed: { id: RunId; reason: string };
  /** The start of a keep, a skip or an undo, with the whole change, before any file is written (write-ahead). */
  changing: {
    id: ChangeId;
    kind: ChangeKind;
    /** Each file's contents before and after. A skip has none. */
    files: FileChange[];
    /** The take that a keep or a skip acts on. */
    takeId?: TakeId;
    /**
     * The other open takes that a keep sets aside: the other takes of the
     * kept take's ask (every line and version), and of the asks whose
     * takes it refined. In older versions, a keep set aside every other
     * open take. A skip has none: it skips the take's whole line, and the
     * fold finds the line.
     */
    aside?: TakeId[];
    /** The change that an undo undoes. */
    undoes?: ChangeId;
  };
  /** The end of a change: every file is written. */
  changed: {
    id: ChangeId;
    /** What went wrong when recovery finished the change, such as a file someone changed by hand. */
    note?: string;
  };
  /**
   * A switch of what the app shows. Each ask shows one of its takes, or
   * the original.
   *
   * - With `run`: the ask with this id shows `take`; "" is the original for
   *   that ask only. The other asks keep what they show. The field keeps
   *   its old name: in an older log every run is its own ask, so the run's
   *   id is the ask's id.
   * - Without `run` (the older shape): the app shows `take` and the
   *   original for every other ask; "" is the original for every ask.
   */
  shown: { take: TakeId | ""; run?: RunId };
  /** A comment pinned on an element. A comment does not start a run. */
  comment: {
    id: CommentId;
    text: string;
    stamp: Stamp;
    /** The take that showed when the comment was made; "" is the original. */
    take: TakeId | "";
    context?: PageContext;
  };
  /** A comment resolved, or opened again. */
  resolved: { id: CommentId; resolved: boolean };
  /**
   * A look of a run: the pictures of the page that the agent got, saved in
   * `.onsite/looks/`. `by: "start"`: the core took it when the run
   * started; `"tool"`: the agent called page_look. With no picture,
   * `missed` says why, such as no tab that answered in time.
   */
  looked: {
    run: RunId;
    look: LookId;
    by: "start" | "tool";
    shots: LookShot[];
    /** The take of the run that the page showed, or "" for the original. */
    take?: TakeId | "";
    /** The window's size in CSS pixels. */
    viewport?: { w: number; h: number };
    /** The parts that the pictures show as boxes marked "not drawn". */
    notDrawn?: NotDrawn[];
    /** Why the look has no picture. */
    missed?: string;
  };
}

export type LogType = keyof LogPayloads;

/** One line of the log. */
export type LogEvent = {
  [T in LogType]: {
    /** From 1, one more than the line before. */
    seq: number;
    /** ISO 8601. */
    at: string;
    type: T;
    payload: LogPayloads[T];
  };
}[LogType];

// ─── The folded state (what the overlay reads) ─────────────────────────

/** One step of a run as the overlay shows it: a read, a list, a write with its lines, or a look at the page. */
export interface StepView {
  tool: "src_list" | "src_read" | "src_write" | "src_edit" | "page_look";
  /** The file; "" for a look. */
  path: string;
  /** The number of the take a write went into, within its ask, from 1 (TakeView.no). */
  take?: number;
  from?: number;
  to?: number;
  /** A look's ID. Its pictures are `shots`. */
  look?: LookId;
  /** A look's pictures, page first. Empty when the look missed. */
  shots?: LookShot[];
  /** Why a look has no picture. */
  missed?: string;
}

/** One line of the thread. */
export interface Entry {
  /** The run's or the change's ID. */
  id: string;
  at: string;
  who: "person" | "agent" | "error";
  kind?: AskKind | ChangeKind;
  /** Plain text; the overlay never renders it as HTML. */
  text: string;
  selection?: Selection[];
  files?: FileStat[];
  costUSD?: number;
  /** The change that this undo undid. */
  undoes?: ChangeId;
  /** A later undo undid this change. */
  undone?: boolean;
  /** The numbers of the takes that a run made, within its ask (TakeView.no). */
  takes?: number[];
  /** The number, within its ask, of the take that a keep or a skip acted on. */
  take?: number;
  /** A run's reads and writes, on the person's entry. */
  steps?: StepView[];
  /**
   * The number of takes that the ask asked for, on the person's entry of
   * an ask of 2 or more takes. The frame's bar shows one tag per
   * take before the agent writes any. Absent for an ask of one take.
   */
  count?: number;
  /** The comments sent with an ask. */
  comments?: CommentId[];
  /** On the reply of a run that the person stopped. */
  stopped?: boolean;
}

/** One take as the overlay shows it. */
export interface TakeView {
  id: TakeId;
  /**
   * The take's number within its ask, from 1. A first run numbers its
   * takes 1, 2, 3; a later run that starts new takes numbers them after
   * the ask's last take. Every version of a take has its number.
   */
  no: number;
  /** The run that made it. */
  of: RunId;
  /** The version of the take, from 1. A refine in the take's ask makes the next version. */
  version: number;
  /** The id of version 1 of this take: every version of one take has the same line. */
  line: TakeId;
  /** The take's concept, from a takes reply ("Take 2: a progress ring"). */
  label?: string;
  /**
   * The agent's note on the take: its idea and why it helps, one to three
   * plain sentences. Untrusted text: show it as text only. Absent
   * when the agent left no note, such as in an old log. While the run
   * works, a take with a note is ready: the person can keep or skip it
   *.
   */
  note?: string;
  state: TakeState;
  files: FileStat[];
  stopped?: boolean;
  /**
   * The take's files that changed on disk after the take was made: the
   * disk version is not the take's `before`. The core reads the
   * disk for it, so it is current. Absent when no file moved.
   */
  stale?: string[];
  /**
   * The files of a shown take that a newer ask's shown take also holds.
   * The app serves the newer take's version of such a file; `by`
   * names that take. Absent when the take does not show, or no file of it
   * is covered.
   */
  covered?: Array<{ path: string; by: TakeId }>;
  /**
   * The note card. Absent for an older log's plain note: the
   * overlay shows `note` as one paragraph, with the label as the title.
   */
  card?: NoteCard;
  /** The take's options, with their values now. Absent when the take has none. */
  options?: OptionView[];
}

/** One comment as the overlay shows it. */
export interface CommentView {
  id: CommentId;
  at: string;
  text: string;
  stamp: Stamp;
  /** The file and line of the stamp, split for the changes view. */
  file: string;
  line: number;
  take: TakeId | "";
  /** The number of that take within its ask. */
  takeNo?: number;
  resolved: boolean;
}

/**
 * The state of an ask:
 * - "working": a run of the ask works.
 * - "waiting": a run of the ask waits in the queue, and none works.
 * - "done": the ask has takes, and none is open: kept, skipped or set aside.
 * - "ready": anything else. The ask waits for the person.
 */
export type AskState = "working" | "waiting" | "ready" | "done";

/** One ask as the overlay shows it: a chat of its first run and every later run in it. */
export interface AskView {
  /** The id of the ask's first run. */
  id: RunId;
  /** The ask's short name. Untrusted text: show it as text only. */
  title: string;
  /** The ask's runs, in log order. */
  runs: RunId[];
  /** The open take that the ask shows, or "" for the original. */
  shown: TakeId | "";
  state: AskState;
  /** The seq of the ask's newest event, so the overlay can mark news that the person has not seen. */
  seq: number;
}

/**
 * What a working run does now, between two logged steps. In memory only.
 * - "writing": the model streams the input of a src_write or src_edit
 *   call. The call is logged when it lands.
 * - "thinking": the model thinks. `tokens` is Claude Code's running estimate of
 *   the thinking tokens, when it sends one.
 * - "retrying": a call to the Claude API failed, and Claude Code tries again.
 */
export type LiveStep =
  | {
      type: "writing";
      tool: "src_write" | "src_edit";
      /** The file, once the input names it. */
      path?: string;
      /** The take, by its number within its ask (TakeView.no), once the input names it. */
      take?: number;
      /** The characters of the call's input so far. */
      chars: number;
    }
  | { type: "thinking"; tokens?: number }
  | { type: "retrying"; attempt: number; max: number; status?: number }
  /** One of Onsite's tools works, since `since` (ISO 8601). */
  | { type: "tool"; tool: ToolName; path?: string; since: string };

/** The reply so far of one working run. */
export interface LiveReply {
  run: RunId;
  text: string;
  /** What the run does now. Absent when it does nothing that the log does not show. */
  step?: LiveStep;
  /**
   * When the agent last sent an event (AgentEvent): data came from the
   * model, or a tool call works (ISO 8601). Absent until the first event.
   * The overlay says that the run waits for Claude when it is old.
   */
  dataAt?: string;
  /**
   * The concept of each take from the reply's "Take N: …" lines so far, by
   * the run's take number from 1, "" for a take with no line yet; the bar
   * names its tags with them before the run ends. Absent when the reply
   * has no such line.
   */
  labels?: string[];
}

/** The folded thread: everything the overlay draws, without file contents. */
export interface ThreadState {
  entries: Entry[];
  takes: TakeView[];
  comments: CommentView[];
  /** Every ask, in the order the asks started. */
  asks: AskView[];
  /**
   * The open take that the person or a run showed last, or "" when every
   * ask shows the original. A new ask refines it by default when no shown
   * take holds a selected element's file.
   */
  shown: TakeId | "";
  /**
   * Every take that the app shows: at most one per ask, in ask order.
   * When two of them hold one file, the newer ask's version shows.
   * Empty when every ask shows the original.
   */
  showing: TakeId[];
  /** The runs that work now, in log order. Empty when none works. */
  running: RunId[];
  /**
   * The asks that wait for a free run, first in, first out, except that a
   * run of an ask that works waits until that run ends. Absent when none
   * waits. In memory: a restart fails the asks that waited.
   */
  queue?: RunId[];
  /**
   * The reply so far of each working run, in the order of `running`. In
   * memory only, so a reload during a run picks it up. Absent when no run
   * works.
   */
  live?: LiveReply[];
  /** The seq of the log's last event. */
  seq: number;
}

// ─── Requests from the overlay (plugin middleware under /__onsite/) ────
//
// JSON in and out. Every request must be same-origin (Origin and
// Sec-Fetch-Site, https and HTTP/2 :authority accepted). An error answers
// with an HTTP status and an ErrorBody.

export interface AskRequest {
  message: string;
  /** 1 to MAX_TAKES; default 1. */
  count?: number;
  /**
   * Start from this take. Default: the shown take that serves the
   * files of `context.selection`, the newest when they show takes of more
   * than one ask; when no shown take holds those files, the take shown
   * last. A run builds only on a take of a run that has ended; else it
   * starts from the files on disk. Ignored when `ask` is set and that ask
   * shows a take.
   */
  base?: TakeId;
  context: PageContext;
  comments?: CommentId[];
  /**
   * Continue this ask (the id of its first run). When the ask shows a
   * take, the run refines it: it makes one take, the next version of that
   * take. When the ask shows the original, the run makes new takes,
   * numbered after the ask's last take. When a run of the ask works, the
   * run waits in the queue. Absent: the run starts a new ask.
   */
  ask?: RunId;
  /**
   * The new ask's short name, at most ASK_TITLE_MAX characters. Default:
   * the first selected element's component name or tag, else the first
   * three words of the message. Ignored with `ask`: an ask keeps its title.
   */
  title?: string;
}
export interface AskResponse {
  run: RunId;
  /** The ask waits in the queue: its place, from 1. Absent when it started at once. */
  queued?: number;
}

export interface StopRequest {
  run: RunId;
}

/** Cancels an ask that waits in the queue. It never started, so it wrote nothing. */
export interface CancelRequest {
  run: RunId;
}

/**
 * Shows a take for its ask (the other asks keep what they show), or the
 * original: for one ask when `run` is set, else for every ask.
 */
export interface ShowRequest {
  take: TakeId | "";
  /** With take "": the ask that shows the original, by its id or the id of any of its runs. Ignored with a take. */
  run?: RunId;
}
export interface ShowResponse {
  /** ThreadState.shown after the switch. */
  take: TakeId | "";
  /** ThreadState.showing after the switch. */
  showing: TakeId[];
  /** The files whose served contents changed (one HMR round). */
  files: string[];
}

export interface TakeRequest {
  take: TakeId;
}
export interface ChangeResponse {
  change: ChangeId;
  files: FileStat[];
  /** Set when a file on disk was not as the take found it, or a file was left as it was. */
  note?: string;
}

/** Moves an option of an open take: Onsite rewrites its value in the take's file. */
export interface OptionRequest {
  take: TakeId;
  /** The option's id. */
  option: string;
  /** One of a choice's values, or a number in a range's bounds; a range rounds it to its step. */
  value: OptionValue;
}
export interface OptionResponse {
  /** The value as written. */
  value: OptionValue;
  /** The file that holds the option. */
  path: string;
}

export interface UndoRequest {
  /** The change to undo. It must be the newest keep or skip that no undo undid. */
  change: ChangeId;
}

export interface CommentRequest {
  text: string;
  stamp: Stamp;
  context?: PageContext;
}
export interface CommentResponse {
  id: CommentId;
}

export interface ResolveRequest {
  id: CommentId;
  resolved: boolean;
}

/** An element mark: the stamps of host elements and the CSS selectors of style rules. */
export interface Marks {
  stamps: string[];
  selectors: string[];
}

/** The Alt view: the elements that open takes changed, grouped by the set of takes that changed them. */
export interface AltMarks {
  shown: TakeId | "";
  groups: Array<Marks & { takes: TakeId[] }>;
}

export type FileKind = "pages" | "components" | "styles" | "other";

/** One file in the changes view. */
export interface ChangedFile {
  path: string;
  kind: FileKind;
  status: FileStat["status"];
  /** Each open take that changes the file, with its line counts against disk. */
  takes: Array<{ take: TakeId; no: number; added: number; removed: number }>;
  /** The components in the file whose elements the takes changed (from the stamps). */
  comps: string[];
  /** The open comments on elements of this file. */
  comments: CommentId[];
}

export interface ChangesView {
  groups: Array<{ kind: FileKind; files: ChangedFile[] }>;
  /** Open comments whose file no take changes. */
  comments: CommentId[];
}

export interface DiffQuery {
  take: TakeId;
  path: string;
}
export interface DiffResponse {
  take: TakeId;
  path: string;
  /** A unified diff of the take's file against disk. */
  diff: string;
  added: number;
  removed: number;
}

export interface ExportRequest {
  takes: TakeId[];
  comments?: CommentId[];
  /** Also save the prompt under .onsite/exports/. */
  save?: boolean;
}
export interface ExportResponse {
  markdown: string;
  /** A file name for a download, such as `onsite-export-2026-11-28-1405.md`. */
  filename: string;
  /** The saved file, relative to the Vite root, when save was set. */
  path?: string;
}

/** Where the overlay's dock sits, with its panel. The default is bottom-right. */
export type DockAnchor = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";

export interface Prefs {
  scheme: SchemePref;
  /** The dock's anchor. Missing means bottom-right. */
  dock?: DockAnchor;
  /** Hide the dock button. A double tap of Alt still opens Onsite. Default false. */
  hidden?: boolean;
  /** The model for new runs. Unset: the plugin's `model` option, else the Agent SDK's default. */
  model?: string;
  /** Takes per ask by default, 1 to MAX_TAKES. Default 1. */
  takes?: number;
  /** The runs that work at once, 1 to MAX_RUNNING. Default DEFAULT_RUNS_AT_ONCE. More asks wait in the queue. */
  runsAtOnce?: number;
  /**
   * Skills turned on or off, by `SkillInfo.id`. A skill not listed has its
   * default: project skills on, user skills off.
   */
  skills?: Record<string, boolean>;
  /** The design base for new runs. Unset: Off, no base. */
  designBase?: DesignBase;
  /** How the logo moves while a run works. Missing means hops. */
  working?: WorkingLogo;
  /** The overlay's motion. Missing means system. */
  motion?: MotionPref;
  /** How a frame's corners move while a run of its ask works. Missing means icon. */
  frameMotion?: FrameMotion;
  /** What a frame's outline looks like. Missing means corners. */
  frameOutline?: FrameOutline;
  /** When a frame's label shows. Missing means hover. */
  frameLabels?: FrameLabels;
  /** When a run's take shows in the page. Missing means live. */
  showChanges?: ShowChanges;
  /** The app's size in the side-by-side page. Missing means Fit. */
  viewport?: ViewportPref;
}

/**
 * A size preset of the side-by-side page. "fit" fills the stage; the others
 * have a fixed size: desktop 1440 × 900, laptop 1280 × 800, tablet
 * 768 × 1024, phone 390 × 844.
 */
export type ViewportPreset = "fit" | "desktop" | "laptop" | "tablet" | "phone";

/** The presets, in the order the side-by-side page shows them. */
export const VIEWPORT_PRESETS: readonly ViewportPreset[] = ["fit", "desktop", "laptop", "tablet", "phone"];

/** The smallest and the largest custom width or height of the app's frame, in CSS pixels. */
export const VIEWPORT_MIN = 200;
export const VIEWPORT_MAX = 4000;

/**
 * The app's size in the side-by-side page: a preset, or a custom size.
 * With `preset`, `w` and `h` are left out. Without it, `w` and `h` are the
 * custom size, each a whole number from VIEWPORT_MIN to VIEWPORT_MAX.
 */
export interface ViewportPref {
  preset?: ViewportPreset;
  w?: number;
  h?: number;
}

/**
 * How the logo moves while a run works. "hops": the four corner
 * brackets slide to the next corner together. "relay": one bracket at a
 * time runs to the next corner. "pulse": the brackets stay and the dot pulses.
 */
export type WorkingLogo = "hops" | "relay" | "pulse";

/** The overlay's motion. "system" follows prefers-reduced-motion. */
export type MotionPref = "system" | "full" | "reduce";

/**
 * How a frame's corners move while a run of its ask works. "icon": they
 * move as the logo does (Prefs.working). "off": they stay on the corners.
 */
export type FrameMotion = "icon" | "off";

/**
 * What a frame's outline looks like. "corners": four corner brackets.
 * "line": a line all round, with moving dashes while a run works.
 * "none": no outline; the frame's edges still take a click.
 */
export type FrameOutline = "corners" | "line" | "none";

/**
 * When a frame's label shows. "hover": while the pointer is on the frame
 * or its label, while the label has the keyboard focus, and while the ask's
 * chat is open. "always": all the time. "off": never.
 */
export type FrameLabels = "hover" | "always" | "off";

/**
 * When a run's take shows in the page. "live": at the agent's first write,
 * so each later write updates the page as it lands. "end": once, when the
 * run ends. Each update re-runs the effects of the components it touches,
 * and a write can leave the code half done, so "end" spares the page the
 * repeated effects and the errors between writes.
 */
export type ShowChanges = "live" | "end";

// ─── Design bases ─────────────────────────────────────

/**
 * A design base: a known design system whose written guide the agent
 * follows for the look. Onsite ships no component files.
 */
export type DesignBase = "shadcn" | "radix" | "material";

/** The design bases, in the order the Settings menu lists them. */
export const DESIGN_BASES: readonly DesignBase[] = ["shadcn", "radix", "material"];

/** The name of each design base, for the menu, the prompt and the export. */
export const DESIGN_BASE_NAMES: Readonly<Record<DesignBase, string>> = {
  shadcn: "shadcn/ui + Lucide",
  radix: "Radix Themes + Radix Icons",
  material: "Material 3 + Material Symbols",
};

// ─── Skills and presets ─────────────────────────────────────────────────

/**
 * A Claude skill the agent can use: a folder with a SKILL.md. Onsite gives
 * the agent each turned-on skill's name and description, and the agent
 * reads a skill's SKILL.md with the `skill_read` tool. Onsite never runs a
 * skill's scripts.
 */
export interface SkillInfo {
  /** `"project:<name>"` or `"user:<name>"`. */
  id: string;
  /** From SKILL.md's front matter. */
  name: string;
  description: string;
  /** The app's `.claude/skills`, or the developer's `~/.claude/skills`. */
  source: "project" | "user";
  /** For display: relative to the Vite root for a project skill, `~/.claude/skills/<folder>` for a user skill. */
  path: string;
  /** On for this project, from Prefs.skills or the default. */
  enabled: boolean;
}

/** An Onsite preset: a saved ask that the person runs on the selection. */
export interface Preset {
  id: string;
  name: string;
  /** The ask's message. */
  message: string;
  /** Takes, 1 to MAX_TAKES. Default: Prefs.takes. */
  count?: number;
  /** Shipped with Onsite (read-only), or saved in this project under .onsite/. */
  source: "builtin" | "project";
}

export interface PresetRequest {
  /** Set to update a project preset; unset to make one. */
  id?: string;
  name: string;
  message: string;
  count?: number;
}

/** Read-only facts for the settings menu. */
export interface InfoResponse {
  /** The @useonsite/vite version. */
  version: string;
  /** The source folders the agent may write. */
  src: string[];
  /** The model the next run uses, after Prefs.model and the plugin option; "" for the SDK default. */
  model: string;
  /** The plugin's `model` option, or "". */
  pluginModel: string;
}

export type ErrorCode =
  | "bad_origin"
  | "bad_request"
  | "not_found"
  | "busy"
  | "not_running"
  | "not_queued"
  | "not_open"
  | "moved"
  | "not_newest"
  | "out_of_scope"
  | "too_large"
  | "internal";

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}

/**
 * Every route under /__onsite/, as "METHOD path". A GET passes its request
 * as query parameters; a POST as a JSON body.
 */
export interface Routes {
  "GET state": { req: Record<string, never>; res: ThreadState };
  "POST ask": { req: AskRequest; res: AskResponse };
  "POST stop": { req: StopRequest; res: Record<string, never> };
  "POST cancel": { req: CancelRequest; res: Record<string, never> };
  "POST show": { req: ShowRequest; res: ShowResponse };
  "POST keep": { req: TakeRequest; res: ChangeResponse };
  "POST skip": { req: TakeRequest; res: ChangeResponse };
  /** Asks again for a stale take: its asks, on the files on disk. */
  "POST again": { req: TakeRequest; res: AskResponse };
  "POST undo": { req: UndoRequest; res: ChangeResponse };
  "POST comment": { req: CommentRequest; res: CommentResponse };
  "POST resolve": { req: ResolveRequest; res: Record<string, never> };
  "GET marks": { req: Record<string, never>; res: AltMarks };
  "GET changes": { req: Record<string, never>; res: ChangesView };
  "GET diff": { req: DiffQuery; res: DiffResponse };
  "POST export": { req: ExportRequest; res: ExportResponse };
  "GET prefs": { req: Record<string, never>; res: Prefs };
  "POST prefs": { req: Prefs; res: Prefs };
  "GET info": { req: Record<string, never>; res: InfoResponse };
  "GET skills": { req: Record<string, never>; res: { skills: SkillInfo[] } };
  "GET presets": { req: Record<string, never>; res: { presets: Preset[] } };
  "POST preset": { req: PresetRequest; res: Preset };
  "POST delete-preset": { req: { id: string }; res: Record<string, never> };
  /** Moves an option of a take: the person's write. */
  "POST option": { req: OptionRequest; res: OptionResponse };
  /**
   * The overlay's pictures for a look that `onsite:look` asked for. Its
   * body may be larger than other routes' (LOOK_BODY_MAX). The picture
   * files are served under LOOK_FILES_PATH, not as a JSON route.
   */
  "POST look": { req: LookRequest; res: Record<string, never> };
}

/** The largest body of `POST look`, in bytes: the pictures as base64. */
export const LOOK_BODY_MAX = 24 * 1024 * 1024;
export type RouteKey = keyof Routes;

// ─── Events from the server (Vite's WebSocket, server.ws custom events) ─
//
// The server sends with `server.ws.send(event, data)`; the overlay listens
// with a hot context from `/@vite/client`. No second port, no token.

/** A write of the shown take landed by HMR: flash the elements it changed. */
export interface FlashEvent {
  take: TakeId;
  path: string;
  from: number;
  to: number;
  marks: Marks;
}

/** The reply so far of the running run, with what it does now (LiveReply). */
export interface TextEvent {
  run: RunId;
  text: string;
  /** Absent: the run does nothing now that the log does not show. */
  step?: LiveStep;
  dataAt?: string;
}

/**
 * The core asks the page for a look. The overlay draws the window and
 * the elements of `stamps`, and answers with `POST look`.
 */
export interface LookEvent {
  id: LookId;
  run: RunId;
  /** The stamps of the elements that the person selected for the run's ask. */
  stamps: string[];
}

export interface WsEvents {
  /** The whole folded state, after every logged event. */
  "onsite:state": ThreadState;
  /** The agent's reply so far, as it grows. */
  "onsite:text": TextEvent;
  /** Sent after Vite has sent the HMR update of a write into the shown take. The overlay waits for `vite:afterUpdate`, then flashes. */
  "onsite:flash": FlashEvent;
  /** Sent after the HMR updates that went out before it. The first tab that answers wins. */
  "onsite:look": LookEvent;
}
export type WsEventName = keyof WsEvents;

// ─── Scope, tools and the agent ────────────────────────────────────────

/**
 * The path scope of one app. Paths are relative to the Vite root, with
 * forward slashes. It refuses an absolute path, `..`, a hidden file, a
 * symbolic link that leaves the scope, a type that is not source or style,
 * and a file over MAX_FILE. A refusal throws an OnsiteError with code
 * "out_of_scope" or "too_large".
 */
export interface Scope {
  /** The Vite root, absolute. */
  readonly root: string;
  /** The source folders, relative to root, such as ["src"]. The agent writes only here. */
  readonly src: readonly string[];
  /** The absolute path of a file the agent may write. */
  writable(rel: string): string;
  /** The absolute path of a file the agent may read: a writable file, or a rule file (see rulesFor) or a Markdown doc in root outside node_modules and hidden folders. */
  readable(rel: string): string;
  /** The files under a source folder, relative to root, sorted. */
  list(dir: string): Promise<string[]>;
  /** The root-relative path of an absolute path, or null when it is not in a source folder. */
  rel(abs: string): string | null;
  /** The rule files on the path of each file: AGENTS.md and CLAUDE.md in root and in each folder down to the file. */
  rulesFor(files: readonly string[]): Promise<string[]>;
}

/** What the agent gives take_note. The core checks each field: the types are not trusted. */
export interface NoteInput {
  title: unknown;
  why: unknown;
  points: unknown;
  /** 0 to MAX_OPTIONS options (OptionSpec). */
  options?: unknown;
}

/**
 * The file tools of one run. Core implements it; the agent package wraps it
 * as SDK tools. Writes go into a take, never to disk, and each write is
 * logged before it lands. Reads and lists log a step.
 */
export interface Workspace {
  readonly run: RunId;
  /** The number of takes, 1 to MAX_TAKES. */
  readonly count: number;
  /** The files under dir, with the files that the takes add. */
  list(dir: string): Promise<string[]>;
  /**
   * A file: the take's version first, then the disk. Without take: in a run
   * of one take, take 1's version; in a run of 2 or 3, the version before
   * any take (the base take's, if any).
   */
  read(path: string, take?: number): Promise<string>;
  /** Write a whole file into take n (1 to count). Returns the lines it changed. */
  write(path: string, content: string, take: number): Promise<Write>;
  /** Replace one exact piece of a file in take n. `old` must occur exactly once. */
  edit(path: string, old: string, replacement: string, take: number): Promise<Write>;
  /**
   * Notes take n's idea as a card, with the take's options.
   * Each field is checked and cleaned: no code block, each path shortened
   * to its last part, each length in its limits. Each option's marker must
   * be in one of the take's files, right after its default value. A
   * refusal throws an OnsiteError with a reason for the agent. Returns the
   * card and the options as logged. A later note for the take replaces both.
   */
  note(take: number, input: NoteInput): Promise<{ card: NoteCard; options: TakeOption[] }>;
  /** The takes as they are now, also while the run works. */
  takes(): Take[];
}

/**
 * The file tools; `take_note`, which notes a take's idea;
 * `skill_read`, which returns a turned-on skill's SKILL.md (or another file
 * in its folder); and `page_look`, which returns pictures of the page.
 */
export type ToolName = "src_list" | "src_read" | "src_write" | "src_edit" | "take_note" | "skill_read" | "page_look";

export interface ToolResult {
  text: string;
  isError?: boolean;
  /** Pictures for the model, after the text. Only page_look gives them. */
  images?: ToolImage[];
}

/** One tool the agent can call. The input schema is JSON Schema. */
export interface Tool {
  name: ToolName;
  description: string;
  inputSchema: Record<string, unknown>;
  call(input: unknown, signal: AbortSignal): Promise<ToolResult>;
}

/** What a run asks the agent. */
export interface AgentAsk {
  run: RunId;
  message: string;
  count: number;
  /** The number of the base take within its own ask, when the ask refines a take. */
  baseNo?: number;
  /**
   * The version that the run's one take gets, when the run refines a take
   * of its own ask: the take is the next version of take `baseNo` of this
   * ask. Absent when the run starts new takes.
   */
  version?: number;
  /** The base take's note, when it has one. Agent text: fence it in the prompt. */
  baseNote?: string;
  /** The comments sent with the ask. */
  comments: CommentView[];
  /** Rule files to read first, from Scope.rulesFor on the selected files. */
  rules: string[];
  /** The source folders, for the prompt. */
  src: readonly string[];
  /** The skills turned on for this project, for the prompt and `skill_read`. */
  skills: SkillInfo[];
  /** The model for this run, from Prefs.model; unset for the agent's own default. */
  model?: string;
  /** The design base for this run, as the ask logged it. Unset: Off, and the prompt has no design base guide. */
  designBase?: DesignBase;
  /**
   * The base's packages that the app's package.json lists, in dependencies
   * or devDependencies. The agent may import from these and no others of
   * the base. Set only with designBase; empty when none is installed.
   */
  designPackages?: string[];
  /** The base take's note card, when it has one. Agent text: fence it in the prompt. */
  baseCard?: NoteCard;
  /** The base take's options, with their values now. The agent keeps their markers. */
  baseOptions?: OptionView[];
  /**
   * The look that the core took when the run started: the pictures go
   * with the first message. Absent when no page was open to answer.
   * Pictures of the page are untrusted, as page text is.
   */
  look?: AgentLook;
}

/**
 * What the agent tells the core while it runs.
 * - "text": the reply so far, the whole text.
 * - "writing": the model streams the input of a src_write or src_edit
 *   call. `take` is the call's take input (1 to the ask's count), once the
 *   input names it. It holds until the call lands, or until "idle" or
 *   "thinking".
 * - "thinking": the model thinks; `tokens` is the running estimate, when known.
 * - "retrying": a call to the Claude API failed; Claude Code tries again.
 * - "tool": one of Onsite's tools starts; "idle" comes when it answers.
 * - "idle": the run does nothing now that the log does not show.
 * - "alive": the run got data from the model, or a tool call works. It
 *   comes at most every few seconds.
 */
export type AgentEvent =
  | { type: "text"; text: string }
  | { type: "writing"; tool: "src_write" | "src_edit"; path?: string; take?: number; chars: number }
  | { type: "thinking"; tokens?: number }
  | { type: "retrying"; attempt: number; max: number; status?: number }
  | { type: "tool"; tool: ToolName; path?: string }
  | { type: "idle" }
  | { type: "alive" };

export interface AgentResult {
  reply: string;
  usage: Usage;
  /** True when the signal stopped the run. The takes keep what was written. */
  stopped?: boolean;
  /**
   * For a run that stopped: one plain line on the last data from the
   * model and how long before the end it came, such as "Last data from
   * Claude: thinking, 4 min 10 s before the end." The core adds it to the
   * reply, or to the reason of a run that ran out of time.
   */
  last?: string;
}

/**
 * The agent. The real one calls the Claude Agent SDK with in-process tools;
 * the fake replays scripted tool calls. They are interchangeable.
 *
 * - `onEvent` gets the reply so far as it grows (`text`, the whole text,
 *   not a delta), and what the run does now (AgentEvent).
 * - When `signal` aborts, `run` resolves soon with `stopped: true`.
 * - It rejects only on a real failure (no login, a model error).
 */
export interface Agent {
  run(
    ask: AgentAsk,
    context: PageContext,
    tools: Tool[],
    onEvent: (e: AgentEvent) => void,
    signal: AbortSignal,
  ): Promise<AgentResult>;
}

// ─── The core, as the plugin uses it ───────────────────────────────────

/** What the core tells the plugin. */
export type CoreEvent =
  /** After every logged event. */
  | { type: "state"; state: ThreadState }
  /** The reply so far, with what the run does now (LiveReply). */
  | { type: "text"; run: RunId; text: string; step?: LiveStep; dataAt?: string }
  /**
   * A write landed in a take (logged). The plugin re-serves it when it is
   * the shown take. `by: "person"`: the person moved an option, so
   * nothing flashes.
   */
  | { type: "wrote"; take: TakeId; path: string; from: number; to: number; by?: "person" }
  /**
   * A keep, an undo or a recovery starts to write these files to disk
   * (root-relative paths). The plugin holds the watcher's updates for them
   * until `written`, then sends them in one HMR round.
   */
  | { type: "writing"; change: ChangeId; files: string[] }
  /** The change stopped writing files: every file is written, or a write failed. */
  | { type: "written"; change: ChangeId }
  /**
   * The core asks the page for a look. The plugin sends `onsite:look`
   * after the HMR updates that went out before it; the overlay answers
   * with `POST look` (OnsiteCore.look).
   */
  | ({ type: "look" } & LookEvent)
  /**
   * What the app shows changed: `showing` and `before` are
   * ThreadState.showing after and before the change, `take` and `prev`
   * are ThreadState.shown. `reason: "keep"` comes before the keep writes
   * any file: the plugin then stops serving the kept take without an HMR
   * round, so the files that land on disk arrive as a normal update with
   * nothing new in view. `reason: "stale"` means that a file of a shown
   * take changed on disk, so its ask shows the original.
   */
  | {
      type: "shown";
      take: TakeId | "";
      prev: TakeId | "";
      showing: TakeId[];
      before: TakeId[];
      reason: "show" | "run" | "keep" | "skip" | "undo" | "stale";
    };

/** Options of the core. */
export interface CoreOptions {
  /** The Vite root, absolute. */
  root: string;
  /** Source folders, relative to root. Default ["src"]. */
  src?: string[];
  agent: Agent;
  /** Builds the agent's tools over one run's workspace (packages/agent, createTools). */
  makeTools: (ws: Workspace) => Tool[];
  /** The log file. Default `<root>/.onsite/log.jsonl`. */
  logPath?: string;
  /** For tests: the clock. */
  now?: () => Date;
}

/**
 * The Onsite server's brain, in the dev server's process. `createCore`
 * (packages/core) folds the log and recovers at start: it finishes an
 * unfinished keep or undo and fails an unfinished run.
 */
export interface OnsiteCore {
  readonly scope: Scope;
  state(): ThreadState;
  /**
   * Starts a run and answers at once; the run streams through events. When
   * Prefs.runsAtOnce runs work, or a run of the same ask works, the ask
   * waits in the queue and starts when a run ends. Throws "busy" when
   * MAX_QUEUE asks wait already.
   */
  ask(req: AskRequest): Promise<AskResponse>;
  /** Stops one working run. The other runs go on. */
  stop(run: RunId): Promise<void>;
  /** Cancels an ask that waits in the queue. Throws "not_queued" when it does not wait. */
  cancel(run: RunId): Promise<void>;
  /**
   * Shows a take for its ask; the other asks keep what they show. Take ""
   * shows the original: for the ask of `run` only when it is set, else for
   * every ask.
   */
  show(take: TakeId | "", run?: RunId): Promise<void>;
  keep(take: TakeId): Promise<ChangeResponse>;
  skip(take: TakeId): Promise<ChangeResponse>;
  undo(change: ChangeId): Promise<ChangeResponse>;
  /**
   * Starts a run with a take's asks as the message and the files on disk as
   * its base, for a take that went stale. It merges nothing.
   */
  again(take: TakeId): Promise<AskResponse>;
  /**
   * Vite's watcher saw these files change on disk (root-relative paths). The
   * core reads them again: an open take that holds one may go stale, and a
   * stale shown take gives way to the original (`shown`, reason "stale").
   */
  diskChanged(paths: string[]): Promise<void>;
  comment(req: CommentRequest): Promise<CommentResponse>;
  resolve(req: ResolveRequest): Promise<void>;
  /** A take with its files, also while its run writes it. */
  take(id: TakeId): Take | undefined;
  /**
   * The files that the shown takes overlay: root-relative path → contents.
   * The takes go in ask order, so a newer ask's version of a file wins. A
   * file that the winning take deletes is not in the map: the disk serves
   * it. Empty when every ask shows the original.
   */
  shownFiles(): ReadonlyMap<string, string>;
  changes(): Promise<ChangesView>;
  diff(q: DiffQuery): Promise<DiffResponse>;
  export(req: ExportRequest): Promise<ExportResponse>;
  prefs(): Promise<Prefs>;
  setPrefs(p: Prefs): Promise<Prefs>;
  info(): Promise<InfoResponse>;
  /** The skills in the app's `.claude/skills` and in `~/.claude/skills`, with their state for this project. */
  skills(): Promise<SkillInfo[]>;
  /** The built-in presets, then this project's. */
  presets(): Promise<Preset[]>;
  savePreset(req: PresetRequest): Promise<Preset>;
  deletePreset(id: string): Promise<void>;
  on(listener: (e: CoreEvent) => void): () => void;
  close(): Promise<void>;
  /**
   * Moves an option of an open take: rewrites its value in the
   * take's file and logs the write as the person's. No agent call.
   */
  setOption(req: OptionRequest): Promise<OptionResponse>;
  /**
   * The overlay's answer to a look: the core saves the pictures in
   * `.onsite/looks/` and gives them to the agent. Throws "not_found" when
   * no look waits with that ID, such as when another tab answered first.
   */
  look(req: LookRequest): Promise<void>;
  /** The absolute path of a look's picture file, or null when no look has a file of that name. */
  lookFile(file: string): string | null;
}

/** The plugin's options, in the app's own vite.config.ts: `onsite({ src: ["src"] })`. */
export interface OnsiteOptions {
  /** Source folders, relative to the Vite root. The agent reads and writes only here. Default ["src"]. */
  src?: string[];
  /** The model for the agent. Default: the Agent SDK's default. */
  model?: string;
  /** Turn Onsite off without removing the plugin. Default true. */
  enabled?: boolean;
  /**
   * Stamp a component imported from a package, such as `<WaButton>` or
   * `<Dialog.Root>`, at its usage site, so a click selects it on its own.
   * Set to false when a library rejects unknown props. Default true.
   */
  stampPackages?: boolean;
}
