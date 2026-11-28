// The overlay (T-004): one host element with a shadow root, appended to the
// page's `html` element in a fixed position, so it never changes the app's
// layout. It holds the dock, the panel and the page layer. It talks only
// to the dev server: the routes under /__onsite/ and the server's events
// through Vite's hot context. It never sets a style, a class or an
// attribute on the app's elements.

import type {
  AltMarks,
  ChangeId,
  ChangesView,
  CommentId,
  DiffResponse,
  ExportResponse,
  FlashEvent,
  Scheme,
  SchemePref,
  TakeId,
  TakeView,
  ThreadState,
} from "@onsite/core";
import { MAX_TAKES, SRC_ATTR } from "@onsite/core";
import { type Client, type Connection, connect, type HotLike, httpClient, viteHot } from "./client.ts";
import { pageContext } from "./context/index.ts";
import { altKey, frame, h, isTyping, reducedMotion, sleep } from "./dom.ts";
import { findMarked, PageLayer, stamped } from "./layer.ts";
import { watchScheme } from "./scheme.ts";
import { css } from "./styles.ts";
import { renderDock, renderPanel } from "./views.ts";
import { changeLine, plural, takeName } from "./words.ts";

/** The tag of the overlay's host element. */
export const HOST_TAG = "onsite-overlay";

export type Tab = "thread" | "changes" | "export";
export type Mode = "idle" | "select" | "comment";

export interface MountOptions {
  /** Default: the HTTP client for /__onsite/. */
  client?: Client;
  /** Default: a hot context from Vite's client. Null for none. */
  hot?: HotLike | null | Promise<HotLike | null>;
  /** How long to wait for Vite's update before a flash goes ahead anyway. */
  updateWait?: number;
}

/** The longest press of Alt that counts as a tap, in milliseconds. */
const TAP_MS = 250;
/** The longest gap between two taps of Alt that toggles the panel, in milliseconds. */
const DOUBLE_TAP_MS = 400;

const EMPTY: ThreadState = { entries: [], takes: [], comments: [], shown: "", running: "", seq: 0 };

/** A per-tab convenience: the panel's open state and tab survive a reload. */
const store = {
  get(k: string): string | null {
    try {
      return sessionStorage.getItem(`onsite:${k}`);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null) {
    try {
      if (v === null) sessionStorage.removeItem(`onsite:${k}`);
      else sessionStorage.setItem(`onsite:${k}`, v);
    } catch {
      // Storage is off: the panel starts closed after a reload.
    }
  },
};

export class Overlay {
  readonly host: HTMLElement;
  readonly shadow: ShadowRoot;
  readonly ui: HTMLElement;
  readonly layer: PageLayer;
  readonly client: Client;
  private conn: Connection | null = null;

  // The server's state.
  thread: ThreadState = EMPTY;
  live: { run: string; text: string } | null = null;
  pref: SchemePref = "auto";
  pageScheme: Scheme = "light";
  changes: ChangesView | null = null;

  // The person's state in this tab.
  open = store.get("open") === "1";
  tab: Tab = (store.get("tab") as Tab | null) ?? "thread";
  mode: Mode = "idle";
  pins: Element[] = [];
  commentTarget: Element | null = null;
  chosen: CommentId[] = [];
  openComment = "";
  draft = "";
  count = 1;
  busy = "";
  openSteps = new Set<string>();
  openFile = "";
  diff: DiffResponse | null = null;
  exportTakes: TakeId[] | null = null;
  exportComments: CommentId[] | null = null;
  exportOut: ExportResponse | null = null;
  copied = false;
  toast: { text: string; undo?: ChangeId } | null = null;
  moreOpen = false;

  // The page layer's state.
  hover: Element | null = null;
  alt: "off" | "held" | "pinned" = "off";
  altMarks: AltMarks | null = null;
  altMenu = "";

  /** Keys of the thread lines already drawn, so only new lines animate in. */
  readonly drawn = new Set<string>();
  /** The textarea lives across renders, so focus and typing survive them. */
  readonly textarea: HTMLTextAreaElement;

  private wasOpen = false;
  private altTimer = 0;
  private altAlone = false;
  /** When Alt went down, and when the last tap of Alt alone ended, for the double tap. */
  private altDownAt = 0;
  private lastTapAt = 0;
  private toastTimer = 0;
  private copyTimer = 0;
  private changesTimer = 0;
  private exportTimer = 0;
  private stopScheme: () => void = () => {};
  private recheckScheme: () => void = () => {};
  private update: { promise: Promise<void>; done: () => void } | null = null;
  private flashes: Promise<void> = Promise.resolve();
  private readonly updateWait: number;
  private readonly cleanups: Array<() => void> = [];

  constructor(opts: MountOptions = {}) {
    this.client = opts.client ?? httpClient();
    this.updateWait = opts.updateWait ?? 1000;
    this.host = document.createElement(HOST_TAG);
    this.host.setAttribute("data-onsite-overlay", "");
    // The host itself takes no room: everything inside it is fixed.
    this.host.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0;z-index:2147483647;display:block;";
    this.shadow = this.host.attachShadow({ mode: "open" });
    this.shadow.append(h("style", null, css));
    this.layer = new PageLayer(this.host, () => this.layerState(), {
      show: (t) => this.show(t),
      toggleAltMenu: (k) => {
        this.altMenu = this.altMenu === k ? "" : k;
        this.layer.draw();
      },
      openComment: (id) => {
        this.openComment = id;
        this.layer.draw();
      },
      resolve: (id) => void this.resolve(id, true),
      chooseComment: (id) => this.chooseComment(id),
      altKeyName: altKey,
    });
    this.ui = h("div", { class: "ui", "data-layer": "ui" });
    this.shadow.append(this.layer.root, this.ui);
    this.textarea = h("textarea", { rows: 2 });
    this.textarea.addEventListener("input", () => {
      this.draft = this.textarea.value;
      this.renderComposerState();
    });
    this.textarea.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (this.mode === "comment") void this.addComment();
        else void this.send();
      }
    });
    (document.documentElement ?? document.body).append(this.host);

    const env = {
      doc: document,
      host: this.host,
      point: () => ({ x: innerWidth - 48, y: innerHeight - 48 }),
    };
    const watch = watchScheme(env, (s) => {
      this.pageScheme = s;
      this.render();
    });
    this.pageScheme = watch.scheme;
    this.stopScheme = watch.stop;
    this.recheckScheme = watch.recheck;
    this.listen();
    this.render();
    void this.start(opts.hot === undefined ? viteHot() : opts.hot);
  }

  private async start(hotP: HotLike | null | Promise<HotLike | null>) {
    const hot = await hotP;
    this.conn = connect(this.client, hot, {
      state: (s) => this.onState(s),
      text: (e) => {
        if (e.run !== this.thread.running) return;
        this.live = { run: e.run, text: e.text };
        this.renderLive();
      },
      flash: (e) => this.onFlash(e),
      afterUpdate: () => this.afterUpdate(),
      error: (e) => this.showToast(`Onsite did not answer: ${e.message}`),
    });
    try {
      this.pref = (await this.client.call("GET prefs", {})).scheme;
      this.render();
    } catch {
      // The default, auto, stays.
    }
  }

  /** Reads the state again, as on a reconnect. */
  refresh() {
    return this.conn?.refresh() ?? Promise.resolve();
  }

  // ─── State from the server ───────────────────────────────────────────

  private onState(s: ThreadState) {
    const before = this.thread;
    this.thread = s;
    if (!s.running) this.live = null;
    else if (s.live?.run === s.running && (this.live?.run !== s.running || s.live.text.length >= this.live.text.length))
      this.live = { run: s.running, text: s.live.text };
    else if (this.live && this.live.run !== s.running) this.live = null;
    // Drop what points at things that are gone.
    this.chosen = this.chosen.filter((id) => s.comments.some((c) => c.id === id && !c.resolved));
    if (this.openComment && !s.comments.some((c) => c.id === this.openComment && !c.resolved)) this.openComment = "";
    const takesChanged =
      before.shown !== s.shown || JSON.stringify(before.takes.map(stateOf)) !== JSON.stringify(s.takes.map(stateOf));
    if (takesChanged && this.alt !== "off") void this.loadMarks();
    if (takesChanged) this.diff = null;
    this.render();
    this.loadChangesSoon();
    if (this.open && this.tab === "export") this.loadExportSoon();
  }

  /** A write of the shown take landed: wait for Vite's update, then flash. */
  private onFlash(e: FlashEvent) {
    const wait = this.waitUpdate();
    this.flashes = this.flashes
      .then(async () => {
        await wait;
        // React renders a moment after Vite's update.
        await sleep(60);
        await frame();
        await frame();
        if (this.layer.flash(e.marks) === 0) {
          await sleep(250);
          this.layer.flash(e.marks);
        }
      })
      .catch(() => undefined);
  }

  /** Resolves on Vite's next update, or after updateWait. */
  private waitUpdate(): Promise<void> {
    if (!this.update) {
      let done = () => {};
      const promise = new Promise<void>((ok) => {
        done = ok;
      });
      this.update = { promise, done };
    }
    const p = this.update.promise;
    return Promise.race([p, sleep(this.updateWait)]);
  }

  private afterUpdate() {
    this.update?.done();
    this.update = null;
    this.recheckScheme();
    this.layer.draw();
    if (this.alt !== "off") void this.loadMarks();
  }

  // ─── Page events ─────────────────────────────────────────────────────

  private isOurs(e: Event): boolean {
    return e.composedPath().includes(this.host);
  }

  private listen() {
    const on = <K extends keyof WindowEventMap>(
      type: K,
      fn: (e: WindowEventMap[K]) => void,
      opts: AddEventListenerOptions = { capture: true },
    ) => {
      addEventListener(type, fn, opts);
      this.cleanups.push(() => removeEventListener(type, fn, opts));
    };
    on("mousemove", (e) => this.onMove(e), { capture: true, passive: true });
    on("pointerdown", (e) => this.onDown(e));
    on("mousedown", (e) => this.onDown(e));
    on("click", (e) => this.onClick(e));
    on("keydown", (e) => this.onKey(e));
    on("keyup", (e) => this.onKeyUp(e));
    on("blur", () => this.altUp(), { capture: false });
    on("scroll", () => this.layer.schedule(), { capture: true, passive: true });
    on("resize", () => {
      this.layer.schedule();
      this.recheckScheme();
    });
    const mo = new MutationObserver(() => this.layer.schedule());
    if (document.body)
      mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    this.cleanups.push(() => mo.disconnect());
    // A slow safety net for layout changes that no event names, such as a CSS transition.
    const t = setInterval(() => {
      if (this.layer.busy()) this.layer.schedule();
    }, 500);
    this.cleanups.push(() => clearInterval(t));
  }

  private picking(e: MouseEvent): boolean {
    return this.mode !== "idle" || e.altKey;
  }

  private onMove(e: MouseEvent) {
    if (this.isOurs(e)) return;
    const want = this.picking(e) ? stamped(e.target) : null;
    if (want !== this.hover) {
      this.hover = want;
      this.layer.draw();
    }
  }

  /** In Select and Comment mode, a press on the page goes to the overlay, not the app. */
  private onDown(e: MouseEvent) {
    if (this.isOurs(e) || !this.picking(e) || !stamped(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  private onClick(e: MouseEvent) {
    if (this.isOurs(e)) return;
    if (this.openComment) {
      this.openComment = "";
      this.layer.draw();
    }
    if (!this.picking(e)) return;
    const el = stamped(e.target);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    this.altAlone = false;
    if (this.mode === "comment" && !e.altKey) {
      this.commentTarget = el;
      this.setOpen(true);
      this.render();
      this.textarea.focus();
      return;
    }
    this.togglePin(el);
  }

  togglePin(el: Element) {
    const i = this.pins.indexOf(el);
    if (i >= 0) this.pins.splice(i, 1);
    else this.pins.push(el);
    if (!this.open) this.setOpen(true);
    this.render();
  }

  private activeInside(): Element | null {
    let a: Element | null = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  private onKey(e: KeyboardEvent) {
    if (e.key === "Alt") {
      if (!e.repeat) {
        this.altAlone = true;
        this.altDownAt = performance.now();
        clearTimeout(this.altTimer);
        // After a moment, so a shortcut such as Alt+L does not flash the view.
        this.altTimer = window.setTimeout(() => this.altDown(), 150);
      }
      return;
    }
    if (e.altKey) {
      this.altAlone = false;
      if (this.alt !== "held") {
        clearTimeout(this.altTimer);
        this.altTimer = 0;
      }
    }
    if (e.key === "Escape") {
      if (this.openComment) this.openComment = "";
      else if (this.moreOpen) this.moreOpen = false;
      else if (this.altMenu) this.altMenu = "";
      else if (this.mode !== "idle") this.setMode("idle");
      else if (this.open && this.isOurs(e)) this.setOpen(false);
      else return;
      this.render();
      return;
    }
    const typing = isTyping(this.activeInside());
    if (this.open && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "c" || e.key === "C")) {
      e.preventDefault();
      this.setMode(this.mode === "comment" ? "idle" : "comment");
    }
  }

  private onKeyUp(e: KeyboardEvent) {
    if (e.key !== "Alt") return;
    // Alt pressed and released alone focuses the browser's menu bar on
    // Windows and Linux. The overlay uses Alt, so it keeps that from happening.
    if (this.altAlone) e.preventDefault();
    const tap = this.altAlone && performance.now() - this.altDownAt < TAP_MS;
    this.altAlone = false;
    this.altUp();
    // Two quick taps of Alt alone open or close the panel. A hold, an
    // Alt-click or an Alt shortcut is not a tap.
    if (!tap) {
      this.lastTapAt = 0;
      return;
    }
    const now = performance.now();
    if (this.lastTapAt && now - this.lastTapAt < DOUBLE_TAP_MS) {
      this.lastTapAt = 0;
      this.setOpen(!this.open);
    } else {
      this.lastTapAt = now;
    }
  }

  private altDown() {
    this.altTimer = 0;
    if (this.alt !== "off") return;
    this.alt = "held";
    this.altMenu = "";
    void this.loadMarks();
    this.render();
  }

  private altUp() {
    clearTimeout(this.altTimer);
    this.altTimer = 0;
    if (this.hover && this.mode === "idle") this.hover = null;
    if (this.alt === "held") {
      this.alt = "off";
      this.altMarks = null;
      this.altMenu = "";
    }
    this.render();
  }

  /** The Changes button in the panel: the hold-Alt view, without holding Alt. */
  toggleAltView() {
    if (this.alt === "pinned") {
      this.alt = "off";
      this.altMarks = null;
      this.altMenu = "";
    } else {
      this.alt = "pinned";
      void this.loadMarks();
    }
    this.render();
  }

  private async loadMarks() {
    try {
      const marks = await this.client.call("GET marks", {});
      if (this.alt === "off") return;
      // React renders a moment after an update: find the elements then.
      await frame();
      this.altMarks = marks;
      this.layer.draw();
    } catch {
      // The server did not answer: the view stays empty.
    }
  }

  // ─── Panel actions ───────────────────────────────────────────────────

  setOpen(open: boolean) {
    this.open = open;
    store.set("open", open ? "1" : null);
    if (!open) {
      this.mode = "idle";
      this.commentTarget = null;
      this.moreOpen = false;
      if (this.alt === "pinned") {
        this.alt = "off";
        this.altMarks = null;
      }
    }
    this.render();
    if (open) {
      this.loadChangesSoon();
      queueMicrotask(() => this.textarea.focus());
    }
  }

  setTab(tab: Tab) {
    this.tab = tab;
    store.set("tab", tab);
    this.moreOpen = false;
    if (tab === "export") {
      this.copied = false;
      this.loadExportSoon(0);
    }
    if (tab === "changes") this.loadChangesSoon(0);
    this.render();
  }

  setMode(mode: Mode) {
    this.mode = mode;
    this.commentTarget = null;
    if (mode === "idle") this.hover = null;
    this.render();
    if (mode !== "idle") this.textarea.focus();
  }

  setCount(n: number) {
    this.count = Math.max(1, Math.min(MAX_TAKES, n));
    this.render();
  }

  async cycleScheme() {
    const order: SchemePref[] = ["auto", "dark", "light"];
    const next = order[(order.indexOf(this.pref) + 1) % order.length] ?? "auto";
    this.pref = next;
    this.render();
    try {
      this.pref = (await this.client.call("POST prefs", { scheme: next })).scheme;
      this.render();
    } catch (e) {
      this.showToast(`Could not keep the scheme: ${(e as Error).message}`);
    }
  }

  /** The scheme the panel shows now. */
  panelScheme(): Scheme {
    return this.pref === "auto" ? this.pageScheme : this.pref;
  }

  openTakes(): TakeView[] {
    return this.thread.takes.filter((t) => t.state === "open");
  }

  shownTake(): TakeView | undefined {
    return this.thread.shown ? this.thread.takes.find((t) => t.id === this.thread.shown) : undefined;
  }

  canSend(): boolean {
    return !this.busy && !this.thread.running && (this.draft.trim() !== "" || this.chosen.length > 0);
  }

  async send() {
    if (!this.canSend()) return;
    const message = this.draft.trim() || "Work on the comments I chose.";
    const context = pageContext(this.pins, { host: this.host, scheme: this.pageScheme });
    const comments = [...this.chosen];
    this.busy = "ask";
    this.render();
    try {
      await this.client.call("POST ask", {
        message,
        count: this.count,
        ...(this.thread.shown ? { base: this.thread.shown } : {}),
        context,
        ...(comments.length ? { comments } : {}),
      });
      this.draft = "";
      this.textarea.value = "";
      this.pins = [];
      this.chosen = [];
      this.count = 1;
      this.mode = "idle";
      this.tab = "thread";
      store.set("tab", "thread");
    } catch (e) {
      this.showToast((e as Error).message);
    } finally {
      this.busy = "";
      this.render();
    }
  }

  async stop() {
    const run = this.thread.running;
    if (!run) return;
    try {
      await this.client.call("POST stop", { run });
    } catch (e) {
      this.showToast((e as Error).message);
    }
  }

  /** Shows a take, or the original, by HMR. The elements it switches get a short unblur. */
  async show(take: TakeId | "") {
    if (this.busy || take === this.thread.shown) return;
    const prev = this.thread.shown;
    this.busy = "show";
    this.render();
    let marks: AltMarks | null = null;
    try {
      marks = await this.client.call("GET marks", {});
    } catch {
      marks = null;
    }
    const wait = this.waitUpdate();
    try {
      const out = await this.client.call("POST show", { take });
      this.thread = { ...this.thread, shown: out.take };
      if (out.files.length) {
        await wait;
        await frame();
        const groups = (marks?.groups ?? []).filter((g) => g.takes.includes(take) || g.takes.includes(prev));
        this.layer.swap(groups.flatMap((g) => findMarked(g, this.host)));
      }
    } catch (e) {
      this.showToast((e as Error).message);
    } finally {
      this.busy = "";
      this.render();
      if (this.alt !== "off") void this.loadMarks();
    }
  }

  async keep(take: TakeView) {
    if (this.busy) return;
    this.busy = "keep";
    this.render();
    try {
      const out = await this.client.call("POST keep", { take: take.id });
      const files = out.files.length ? ` · ${plural(out.files.length, "file")} written` : "";
      this.showToast(`Kept ${takeName(take.no)}${files}${out.note ? `. ${out.note}` : ""}`, out.change);
    } catch (e) {
      this.showToast((e as Error).message);
    } finally {
      this.busy = "";
      this.render();
    }
  }

  async skip(take: TakeView) {
    if (this.busy) return;
    this.busy = "skip";
    this.render();
    try {
      const out = await this.client.call("POST skip", { take: take.id });
      this.showToast(`${takeName(take.no)} skipped · no file changed${out.note ? `. ${out.note}` : ""}`);
    } catch (e) {
      this.showToast((e as Error).message);
    } finally {
      this.busy = "";
      this.render();
    }
  }

  async undo(change: ChangeId) {
    if (this.busy) return;
    this.busy = "undo";
    this.toast = null;
    this.render();
    try {
      const out = await this.client.call("POST undo", { change });
      const e = this.thread.entries.find((x) => x.id === change);
      this.showToast(
        `Undone: ${e ? changeLine(e).split(" · ")[0]?.toLowerCase() : "the change"}${out.note ? `. ${out.note}` : ""}`,
      );
    } catch (e) {
      this.showToast((e as Error).message);
    } finally {
      this.busy = "";
      this.render();
    }
  }

  /** The newest keep or skip that no undo undid: the one change Undo offers. */
  lastChange(): ChangeId | "" {
    const last = [...this.thread.entries]
      .reverse()
      .find((e) => e.who === "agent" && (e.kind === "keep" || e.kind === "skip" || e.kind === "undo"));
    return last && last.kind !== "undo" && !last.undone ? last.id : "";
  }

  async addComment() {
    const el = this.commentTarget;
    const text = this.draft.trim();
    if (!el || !text || this.busy) return;
    this.busy = "comment";
    this.render();
    try {
      const comp = el.getAttribute("data-onsite-comp");
      await this.client.call("POST comment", {
        text,
        stamp: { src: el.getAttribute(SRC_ATTR) ?? "", ...(comp ? { comp } : {}) },
        context: pageContext([el], { host: this.host, scheme: this.pageScheme }),
      });
      this.draft = "";
      this.textarea.value = "";
      this.commentTarget = null;
      this.showToast("Comment added · it starts no run");
    } catch (e) {
      this.showToast((e as Error).message);
    } finally {
      this.busy = "";
      this.render();
    }
  }

  async resolve(id: CommentId, resolved: boolean) {
    try {
      await this.client.call("POST resolve", { id, resolved });
      if (resolved) this.chosen = this.chosen.filter((c) => c !== id);
      this.openComment = "";
    } catch (e) {
      this.showToast((e as Error).message);
    }
    this.render();
  }

  chooseComment(id: CommentId) {
    this.chosen = this.chosen.includes(id) ? this.chosen.filter((c) => c !== id) : [...this.chosen, id];
    this.render();
  }

  // ─── Changes and export ──────────────────────────────────────────────

  loadChangesSoon(ms = 150) {
    if (!this.open) return;
    clearTimeout(this.changesTimer);
    this.changesTimer = window.setTimeout(async () => {
      try {
        this.changes = await this.client.call("GET changes", {});
        this.render();
      } catch {
        // The view keeps what it had.
      }
    }, ms);
  }

  async openDiff(path: string, take: TakeId) {
    if (this.diff && this.diff.path === path && this.diff.take === take) {
      this.diff = null;
      this.render();
      return;
    }
    try {
      this.diff = await this.client.call("GET diff", { take, path });
    } catch (e) {
      this.showToast((e as Error).message);
    }
    this.render();
  }

  toggleFile(path: string) {
    this.openFile = this.openFile === path ? "" : path;
    if (this.diff?.path !== this.openFile) this.diff = null;
    this.render();
  }

  /** The takes the export can hold: open and kept ones. */
  exportable(): TakeView[] {
    return this.thread.takes.filter((t) => t.state === "open" || t.state === "kept");
  }

  /** The takes chosen for the export: by default the shown take, else the newest one. */
  exportChosen(): TakeId[] {
    const ids = this.exportable().map((t) => t.id);
    if (this.exportTakes) return this.exportTakes.filter((id) => ids.includes(id));
    if (this.thread.shown && ids.includes(this.thread.shown)) return [this.thread.shown];
    const last = ids.at(-1);
    return last ? [last] : [];
  }

  /** The comments chosen for the export: by default every open comment. */
  exportCommentsChosen(): CommentId[] {
    const open = this.thread.comments.filter((c) => !c.resolved).map((c) => c.id);
    return this.exportComments ? this.exportComments.filter((id) => open.includes(id)) : open;
  }

  toggleExportTake(id: TakeId) {
    const now = this.exportChosen();
    this.exportTakes = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
    this.copied = false;
    this.loadExportSoon(0);
    this.render();
  }

  toggleExportComment(id: CommentId) {
    const now = this.exportCommentsChosen();
    this.exportComments = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
    this.copied = false;
    this.loadExportSoon(0);
    this.render();
  }

  loadExportSoon(ms = 150) {
    clearTimeout(this.exportTimer);
    this.exportTimer = window.setTimeout(async () => {
      try {
        this.exportOut = await this.client.call("POST export", {
          takes: this.exportChosen(),
          comments: this.exportCommentsChosen(),
        });
      } catch (e) {
        this.exportOut = null;
        this.showToast((e as Error).message);
      }
      this.render();
    }, ms);
  }

  async copyExport() {
    const md = this.exportOut?.markdown;
    if (!md) return;
    try {
      await navigator.clipboard.writeText(md);
      this.copied = true;
      clearTimeout(this.copyTimer);
      this.copyTimer = window.setTimeout(() => {
        this.copied = false;
        this.render();
      }, 2000);
    } catch {
      this.showToast("The browser did not allow the copy. Select the prompt and copy it.");
    }
    this.render();
  }

  downloadExport() {
    const out = this.exportOut;
    if (!out) return;
    const url = URL.createObjectURL(new Blob([out.markdown], { type: "text/markdown" }));
    const a = h("a", { href: url, download: out.filename });
    this.shadow.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async saveExport() {
    try {
      const out = await this.client.call("POST export", {
        takes: this.exportChosen(),
        comments: this.exportCommentsChosen(),
        save: true,
      });
      this.exportOut = out;
      this.showToast(out.path ? `Saved to ${out.path}` : "Saved");
    } catch (e) {
      this.showToast((e as Error).message);
    }
    this.render();
  }

  // ─── Toasts ──────────────────────────────────────────────────────────

  /** One toast at a time, bottom centre, for 4 s. */
  showToast(text: string, undo?: ChangeId) {
    clearTimeout(this.toastTimer);
    this.toast = undo ? { text, undo } : { text };
    this.toastTimer = window.setTimeout(() => {
      this.toast = null;
      this.render();
    }, 4000);
    this.render();
  }

  // ─── Rendering ───────────────────────────────────────────────────────

  private layerState() {
    return {
      pageScheme: this.pageScheme,
      hover: this.hover,
      pins: this.pins,
      commentTarget: this.commentTarget,
      comments: this.thread.comments,
      chosen: this.chosen,
      openComment: this.openComment,
      takes: this.thread.takes,
      shown: this.thread.shown,
      alt: this.alt,
      altMarks: this.altMarks,
      altMenu: this.altMenu,
      avoid: this.ui.querySelector(".panel")?.getBoundingClientRect() ?? null,
    };
  }

  /** Draws the dock or the panel, and the page layer, from the state. */
  render() {
    this.host.dataset.scheme = this.panelScheme();
    this.host.dataset.motion = reducedMotion() ? "reduce" : "full";
    const body = this.ui.querySelector<HTMLElement>(".body");
    const stick = body ? body.scrollHeight - body.scrollTop - body.clientHeight < 24 : true;
    const scroll = body?.scrollTop ?? 0;
    const opening = this.open && !this.wasOpen;
    this.wasOpen = this.open;
    // The textarea moves into the new panel; moving it drops its focus, so keep it.
    const focused = this.shadow.activeElement === this.textarea;
    const { selectionStart, selectionEnd } = this.textarea;
    this.ui.replaceChildren(this.open ? renderPanel(this, opening) : renderDock(this));
    if (focused && this.textarea.isConnected) {
      this.textarea.focus({ preventScroll: true });
      this.textarea.setSelectionRange(selectionStart, selectionEnd);
    }
    const next = this.ui.querySelector<HTMLElement>(".body");
    if (next) next.scrollTop = stick ? next.scrollHeight : scroll;
    this.layer.draw();
  }

  /** Puts the reply so far in place, without a whole render. */
  private renderLive() {
    const el = this.ui.querySelector<HTMLElement>("[data-live]");
    if (!el || !this.live) return this.render();
    el.replaceChildren(document.createTextNode(this.live.text), h("span", { class: "caret", "aria-hidden": "true" }));
    const body = this.ui.querySelector<HTMLElement>(".body");
    if (body && body.scrollHeight - body.scrollTop - body.clientHeight < 80) body.scrollTop = body.scrollHeight;
  }

  /** Updates the Send button as the person types, without a whole render. */
  private renderComposerState() {
    const send = this.ui.querySelector<HTMLButtonElement>("[data-send]");
    if (send) send.disabled = !this.canSend();
    const add = this.ui.querySelector<HTMLButtonElement>("[data-add-comment]");
    if (add) add.disabled = !this.commentTarget || !this.draft.trim() || Boolean(this.busy);
  }

  /** Removes the overlay from the page. */
  destroy() {
    for (const c of this.cleanups) c();
    this.stopScheme();
    clearTimeout(this.toastTimer);
    clearTimeout(this.changesTimer);
    clearTimeout(this.exportTimer);
    this.host.remove();
  }
}

const stateOf = (t: TakeView) => `${t.id}:${t.state}`;
