// The side-by-side page (STUDIO_PATH): the app in a frame at a size the
// person chooses, and the chat in a column beside it. The plugin serves a
// small HTML shell; this file draws the page in it.
//
// - The top bar: the logo, the app page's path (Enter loads it in the
//   frame), the size presets, the width and the height, the zoom while the
//   frame is scaled down, and Back to the page.
// - The stage: the app in a same-origin frame, in the middle, with the size
//   line above it. A frame larger than the stage is scaled down with a CSS
//   transform on the frame element, which is Onsite's own element. Handles
//   on its right and bottom edges resize it.
// - The chat column. The overlay in the frame finds the studio (link.ts)
//   and mounts its panel here. Everything else the panel needs, such as the
//   selection and the page layer, stays with that overlay in the frame.
//
// The studio keeps the size in the prefs (Prefs.viewport). It is no app
// page: it never answers a look (the frame does), and it never draws over
// the app.

import { type Prefs, STUDIO_ATTR, VIEWPORT_MAX, VIEWPORT_MIN, VIEWPORT_PRESETS, type ViewportPref } from "@onsite/core";
import { type Client, httpClient } from "./client.ts";
import { h, svg } from "./dom.ts";
import { ICONS, mark } from "./icons.ts";
import { STUDIO_KEY, type StudioLink } from "./link.ts";
import {
  appPath,
  clampSide,
  dragSize,
  type Edge,
  frameSize,
  PRESET_LABEL,
  roomOf,
  type Size,
  sizeLine,
  viewportPref,
  zoomFor,
  zoomText,
} from "./stage.ts";
import { DARK, EASE, LIGHT, vars } from "./styles.ts";

/** The tag of the studio's host element. */
export const STUDIO_TAG = "onsite-studio";

/** How often the studio reads the frame's address, for a navigation inside the app, in milliseconds. */
const WATCH_MS = 400;
/** How long the studio waits after the last change of the size before it saves it, in milliseconds. */
const SAVE_WAIT = 400;
/** The step of an arrow key on a resize handle, in CSS pixels; with Shift, five times as much. */
const KEY_STEP = 10;

const SANS = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const RELOAD =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';

const studioCss = `
:host { all: initial; position: fixed; inset: 0; display: block; ${vars(LIGHT)} }
@media (prefers-color-scheme: dark) { :host { ${vars(DARK)} } }
:host([data-scheme="dark"]) { ${vars(DARK)} }
:host([data-scheme="light"]) { ${vars(LIGHT)} }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.studio { position: absolute; inset: 0; display: grid; grid-template-columns: minmax(0, 1fr) var(--col, 420px);
  grid-template-rows: auto minmax(0, 1fr); background: var(--os-soft); color: var(--os-ink); font: 13px/1.4 ${SANS};
  -webkit-font-smoothing: antialiased; }
@media (max-width: 900px) { .studio { --col: 340px; } }
button, input { font: inherit; color: inherit; }
.sbar { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 8px 12px; min-width: 0;
  background: var(--os-panel); border-bottom: 1px solid var(--os-line); }
.brand { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; letter-spacing: -.01em; flex: 0 0 auto; }
.path { display: flex; align-items: center; flex: 1 1 220px; min-width: 120px; max-width: 420px; height: 32px; padding: 0 2px 0 10px;
  border: 1px solid var(--os-line); border-radius: 8px; background: var(--os-surface); }
.path:focus-within { outline: 2px solid var(--os-accent); outline-offset: 1px; }
.path input { flex: 1 1 auto; min-width: 0; border: 0; outline: 0; background: none; font: 12.5px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
.ibtn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0;
  border-radius: 6px; background: none; color: var(--os-muted); cursor: pointer; flex: 0 0 auto; }
.ibtn:hover { color: var(--os-ink); background: var(--os-hover); }
.seg { display: flex; flex: 0 0 auto; padding: 3px; gap: 2px; border-radius: 9px; background: var(--os-seg); }
.seg button { min-height: 26px; padding: 0 9px; border: 0; border-radius: 6px; background: transparent; color: var(--os-muted);
  font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap; transition: background-color .14s ${EASE}, color .14s ${EASE}; }
.seg button:hover { color: var(--os-ink); }
.seg button[aria-pressed="true"] { background: var(--os-surface); color: var(--os-ink); box-shadow: var(--os-shadow-sm); }
.dims { display: inline-flex; align-items: center; gap: 4px; flex: 0 0 auto; color: var(--os-muted); }
.dims input { width: 62px; height: 30px; padding: 0 6px; border: 1px solid var(--os-line); border-radius: 7px; background: var(--os-surface);
  font-variant-numeric: tabular-nums; text-align: right; }
.zoom { flex: 0 0 auto; min-width: 38px; color: var(--os-muted); font-variant-numeric: tabular-nums; }
.grow { flex: 1 1 auto; }
.btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--os-line); border-radius: 8px;
  background: var(--os-surface); font-weight: 500; cursor: pointer; white-space: nowrap; flex: 0 0 auto; }
.btn:hover { background: var(--os-hover); }
.btn:focus-visible, .ibtn:focus-visible, .seg button:focus-visible, .dims input:focus-visible, .handle:focus-visible {
  outline: 2px solid var(--os-accent); outline-offset: 2px; }
@media (max-width: 1100px) { .brand span, .zoom:empty { display: none; } }
.stage { position: relative; grid-column: 1; grid-row: 2; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 8px; padding: 24px; min-width: 0; min-height: 0; overflow: hidden; }
.sizeline { flex: 0 0 auto; height: 20px; color: var(--os-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.box { position: relative; flex: 0 0 auto; border-radius: 8px; background: #fff; box-shadow: 0 0 0 1px var(--os-line), var(--os-shadow-md); }
.box iframe { position: absolute; top: 0; left: 0; border: 0; border-radius: 8px; background: #fff; transform-origin: 0 0; display: block; }
.handle { position: absolute; z-index: 1; padding: 0; border: 0; background: none; touch-action: none; }
.handle::after { content: ""; position: absolute; border-radius: 3px; background: var(--os-line); transition: background-color .12s ${EASE}; }
.handle:hover::after, .handle.on::after { background: var(--os-accent); }
.handle.right { top: 0; bottom: 0; right: -14px; width: 14px; cursor: ew-resize; }
.handle.right::after { top: 50%; left: 5px; width: 4px; height: 40px; margin-top: -20px; }
.handle.bottom { left: 0; right: 0; bottom: -14px; height: 14px; cursor: ns-resize; }
.handle.bottom::after { left: 50%; top: 5px; height: 4px; width: 40px; margin-left: -20px; }
.handle.corner { right: -14px; bottom: -14px; width: 14px; height: 14px; cursor: nwse-resize; }
.handle.corner::after { right: 4px; bottom: 4px; width: 6px; height: 6px; border-radius: 50%; }
.shield { position: absolute; inset: 0; z-index: 2; }
.column { position: relative; grid-column: 2; grid-row: 2; min-width: 0; min-height: 0; border-left: 1px solid var(--os-line);
  background: var(--os-panel); }
.wait { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px; text-align: center;
  color: var(--os-muted); }
`;

export interface StudioOptions {
  /** Default: the HTTP client for /__onsite/. */
  client?: Client;
}

/**
 * The side-by-side page. One per document: it puts its StudioLink on the
 * window, where the overlay in its frame finds it.
 */
export class Studio {
  readonly host: HTMLElement;
  readonly shadow: ShadowRoot;
  readonly frame: HTMLIFrameElement;
  readonly column: HTMLElement;
  /** The size of the frame: a preset, or a custom size. */
  pref: ViewportPref = { preset: "fit" };
  /** The frame's size now, in CSS pixels, and its scale on the stage. */
  size: Size = { w: 0, h: 0 };
  zoom = 1;
  private readonly client: Client;
  private readonly stage: HTMLElement;
  private readonly box: HTMLElement;
  private readonly shield: HTMLElement;
  private readonly line: HTMLElement;
  private readonly zoomEl: HTMLElement;
  private readonly pathEl: HTMLInputElement;
  private readonly wEl: HTMLInputElement;
  private readonly hEl: HTMLInputElement;
  private readonly wait: HTMLElement;
  private readonly presets: HTMLButtonElement[];
  /** The path that the frame shows, as the studio knows it last. */
  private path: string;
  /** Vite's base, such as "/" or "/app/": the page that a bad path loads. */
  private readonly base: string;
  /** The person moves a handle now. */
  private drag: {
    edge: Edge;
    pointer: number;
    x: number;
    y: number;
    start: Size;
    zoom: number;
    el: HTMLElement;
  } | null = null;
  /** The person changed the size before the prefs came: the prefs do not take it back. */
  private chosen = false;
  private saveTimer = 0;
  private readonly cleanups: Array<() => void> = [];

  constructor(opts: StudioOptions = {}) {
    this.client = opts.client ?? httpClient();
    this.base = location.pathname.replace(/__onsite\/studio\/?$/, "") || "/";
    this.path = appPath(new URLSearchParams(location.search).get("path"), location.origin, this.base);

    this.host = document.createElement(STUDIO_TAG);
    this.shadow = this.host.attachShadow({ mode: "open" });

    this.pathEl = h("input", {
      type: "text",
      spellcheck: "false",
      autocomplete: "off",
      "aria-label": "The page in the frame. Press Enter to load it.",
      "data-path": "",
    });
    this.pathEl.value = this.path;
    const form = h(
      "form",
      {
        class: "path",
        "data-path-form": "",
        on: {
          submit: (e) => {
            e.preventDefault();
            this.load(this.pathEl.value);
          },
        },
      },
      this.pathEl,
      h(
        "button",
        {
          class: "ibtn",
          type: "button",
          title: "Reload the page in the frame",
          "aria-label": "Reload the page in the frame",
          "data-reload": "",
          on: { click: () => this.reload() },
        },
        svg(RELOAD),
      ),
    );
    this.presets = VIEWPORT_PRESETS.map((p) =>
      h(
        "button",
        { type: "button", "aria-pressed": "false", "data-preset": p, on: { click: () => this.choose({ preset: p }) } },
        PRESET_LABEL[p],
      ),
    );
    const side = (label: string, hook: string) =>
      h("input", {
        type: "number",
        min: VIEWPORT_MIN,
        max: VIEWPORT_MAX,
        step: 1,
        inputmode: "numeric",
        "aria-label": label,
        [hook]: "",
        on: {
          change: () => this.typed(),
          keydown: (e) => {
            if ((e as KeyboardEvent).key === "Enter") this.typed();
          },
        },
      });
    this.wEl = side("Width in pixels", "data-w");
    this.hEl = side("Height in pixels", "data-h");
    this.zoomEl = h("span", { class: "zoom", title: "The frame is scaled down to fit", "data-zoom": "" });
    const bar = h(
      "header",
      { class: "sbar", "data-studio-bar": "" },
      h("span", { class: "brand", "aria-label": "Onsite" }, svg(mark(20, 3)), h("span", null, "onsite")),
      form,
      h("div", { class: "seg", role: "group", "aria-label": "Size" }, this.presets),
      h("span", { class: "dims" }, this.wEl, h("span", { "aria-hidden": "true" }, "×"), this.hEl),
      this.zoomEl,
      h("span", { class: "grow" }),
      h(
        "button",
        {
          class: "btn",
          type: "button",
          title: "Open this page with Onsite over it",
          "data-back": "",
          on: { click: () => this.leave() },
        },
        svg(ICONS.back),
        "Back to the page",
      ),
    );

    this.frame = h("iframe", { title: "The app", "data-frame": "" });
    this.shield = h("div", { class: "shield", hidden: true, "data-shield": "" });
    const handle = (edge: Edge, label: string) =>
      h("button", {
        class: `handle ${edge}`,
        type: "button",
        "aria-label": label,
        title: label,
        "data-handle": edge,
        on: {
          pointerdown: (e) => this.dragStart(e as PointerEvent, edge),
          keydown: (e) => this.handleKey(e as KeyboardEvent, edge),
        },
      });
    this.box = h(
      "div",
      { class: "box", "data-box": "" },
      this.frame,
      this.shield,
      handle("right", "Drag to change the width; or press the left and right arrow keys"),
      handle("bottom", "Drag to change the height; or press the up and down arrow keys"),
      handle("corner", "Drag to change the size; or press the arrow keys"),
    );
    this.line = h("div", { class: "sizeline", "aria-live": "polite", "data-sizeline": "" });
    this.stage = h("main", { class: "stage", "data-stage": "" }, this.line, this.box);
    this.wait = h("div", { class: "wait", "data-wait": "" }, "Loading the page…");
    this.column = h("aside", { class: "column", "aria-label": "Onsite chat", "data-column": "" }, this.wait);

    this.shadow.append(h("style", null, studioCss), h("div", { class: "studio" }, bar, this.stage, this.column));
    document.body.append(this.host);

    this.link();
    this.layout();
    this.frame.src = this.path;
    this.watch();
    this.skipLooks();
    void this.loadPrefs();
  }

  /** Puts the StudioLink on the window: the overlay in the frame mounts its panel through it. */
  private link() {
    const frame = this.frame;
    let scheme: MutationObserver | null = null;
    const link: StudioLink = {
      win: window,
      column: this.column,
      owns: (f) => f === frame,
      docked: (panel) => {
        scheme?.disconnect();
        scheme = null;
        this.wait.hidden = panel !== null;
        if (!panel) {
          this.host.removeAttribute("data-scheme");
          return;
        }
        // The studio takes the panel's scheme: the person's choice, or the app's page under Auto.
        const follow = () => {
          const s = panel.getAttribute("data-scheme");
          if (s) this.host.setAttribute("data-scheme", s);
        };
        follow();
        scheme = new MutationObserver(follow);
        scheme.observe(panel, { attributes: true, attributeFilter: ["data-scheme"] });
      },
      leave: () => this.leave(),
    };
    (window as unknown as Record<symbol, StudioLink>)[STUDIO_KEY] = link;
    this.cleanups.push(() => {
      scheme?.disconnect();
      delete (window as unknown as Record<symbol, StudioLink | undefined>)[STUDIO_KEY];
    });
  }

  // ─── The page in the frame ───────────────────────────────────────────

  /** The frame's page now, as a path, or null while it has none or shows another origin. */
  current(): string | null {
    try {
      const l = this.frame.contentWindow?.location;
      if (!l || l.href === "about:blank") return null;
      return `${l.pathname}${l.search}${l.hash}`;
    } catch {
      return null;
    }
  }

  /** Loads a page of the app in the frame. A path that is not this origin's, or one of Onsite's own, loads the app's root. */
  load(raw: string) {
    const path = appPath(raw.trim(), location.origin, this.base);
    this.pathEl.value = path;
    this.setPath(path);
    try {
      const w = this.frame.contentWindow;
      if (w && this.current() !== null) w.location.assign(path);
      else this.frame.src = path;
    } catch {
      this.frame.src = path;
    }
  }

  /** Loads the frame's page again. */
  reload() {
    try {
      this.frame.contentWindow?.location.reload();
    } catch {
      this.frame.src = this.path;
    }
  }

  /** Opens the frame's page as the normal page, with the overlay over it. */
  leave() {
    location.assign(this.current() ?? this.path);
  }

  /** Keeps the path field and the studio's own address in step with the frame, also after a navigation inside the app. */
  private watch() {
    const check = () => {
      const now = this.current();
      if (now === null || now === this.path) return;
      this.setPath(now);
      if (this.shadow.activeElement !== this.pathEl) this.pathEl.value = now;
    };
    this.frame.addEventListener("load", check);
    const t = setInterval(check, WATCH_MS);
    this.cleanups.push(() => clearInterval(t));
  }

  /** The studio's own address names the frame's page, so a reload of the studio opens it again. */
  private setPath(path: string) {
    this.path = path;
    try {
      history.replaceState(history.state, "", `${location.pathname}?path=${encodeURIComponent(path)}`);
    } catch {
      // The address stays as it was.
    }
  }

  /**
   * The studio page is no app page: when Vite's client runs here (as in the
   * overlay's source mode), it answers each look with a skip, so the core
   * waits for the frame's answer and counts this page out.
   */
  private skipLooks() {
    const hot = import.meta.hot;
    if (!hot) return;
    hot.on("onsite:look", (e: { id: string }) => {
      void this.client.call("POST look", { id: e.id, skipped: "studio" }).catch(() => undefined);
    });
  }

  // ─── The size ────────────────────────────────────────────────────────

  private async loadPrefs() {
    try {
      const p = await this.client.call("GET prefs", {});
      if (this.chosen) return;
      this.pref = viewportPref(p.viewport);
      this.layout();
    } catch {
      // Fit stays.
    }
  }

  /** The person chose a preset or a custom size: show it, and save it in the prefs a moment later. */
  choose(pref: ViewportPref) {
    this.chosen = true;
    this.pref = pref.preset ? { preset: pref.preset } : { w: clampSide(pref.w ?? 0), h: clampSide(pref.h ?? 0) };
    this.layout();
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.save(), SAVE_WAIT);
  }

  private async save() {
    const viewport = this.pref.preset ? { preset: this.pref.preset } : { w: this.pref.w, h: this.pref.h };
    try {
      await this.client.call("POST prefs", { viewport } as Prefs);
    } catch {
      // The size shows; it is not kept for next time.
    }
  }

  /** The width and the height fields: a custom size, within the limits. */
  private typed() {
    const w = Number(this.wEl.value);
    const hgt = Number(this.hEl.value);
    if (!w || !hgt) return this.layout();
    this.choose({ w, h: hgt });
  }

  /** Sizes the frame and the box around it, from the size and the stage. */
  layout() {
    const stage = { w: this.stage.clientWidth, h: this.stage.clientHeight };
    this.size = frameSize(this.pref, stage);
    // Fit fills the room; a larger size is scaled down to it.
    this.zoom = this.pref.preset === "fit" ? 1 : zoomFor(this.size, roomOf(stage));
    const { w, h: hgt } = this.size;
    this.frame.style.width = `${w}px`;
    this.frame.style.height = `${hgt}px`;
    this.frame.style.transform = this.zoom < 1 ? `scale(${this.zoom})` : "";
    this.box.style.width = `${w * this.zoom}px`;
    this.box.style.height = `${hgt * this.zoom}px`;
    this.line.textContent = sizeLine(this.size, this.pref);
    this.zoomEl.textContent = this.zoom < 1 ? zoomText(this.zoom) : "";
    const active = this.shadow.activeElement;
    if (active !== this.wEl) this.wEl.value = String(Math.round(w));
    if (active !== this.hEl) this.hEl.value = String(Math.round(hgt));
    const on = this.pref.preset ?? "";
    for (const b of this.presets) b.setAttribute("aria-pressed", String(b.dataset.preset === on));
  }

  // ─── The handles ─────────────────────────────────────────────────────

  private dragStart(e: PointerEvent, edge: Edge) {
    if (e.button !== 0 || this.drag) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // No capture: the shield still keeps the frame from taking the moves.
    }
    this.drag = {
      edge,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: { ...this.size },
      zoom: this.zoom,
      el,
    };
    el.classList.add("on");
    // The frame must not take the pointer while the person drags over it.
    this.shield.hidden = false;
    el.addEventListener("pointermove", this.onDragMove);
    el.addEventListener("pointerup", this.onDragEnd);
    el.addEventListener("pointercancel", this.onDragEnd);
  }

  private readonly onDragMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const next = dragSize(d.start, d.edge, e.clientX - d.x, e.clientY - d.y, d.zoom);
    this.pref = { w: next.w, h: next.h };
    this.layout();
  };

  private readonly onDragEnd = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    d.el.removeEventListener("pointermove", this.onDragMove);
    d.el.removeEventListener("pointerup", this.onDragEnd);
    d.el.removeEventListener("pointercancel", this.onDragEnd);
    d.el.classList.remove("on");
    this.shield.hidden = true;
    this.drag = null;
    if (!this.pref.preset) this.choose(this.pref);
  };

  /** The arrow keys on a handle change the size by KEY_STEP pixels, or five times that with Shift. */
  private handleKey(e: KeyboardEvent, edge: Edge) {
    const step = e.shiftKey ? KEY_STEP * 5 : KEY_STEP;
    const dw = edge === "bottom" ? 0 : e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
    const dh = edge === "right" ? 0 : e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0;
    if (!dw && !dh) return;
    e.preventDefault();
    this.choose({ w: this.size.w + dw, h: this.size.h + dh });
  }

  /** Watches the stage's size: Fit and the zoom follow the window. */
  start() {
    const ro = new ResizeObserver(() => this.layout());
    ro.observe(this.stage);
    this.cleanups.push(() => ro.disconnect());
  }

  destroy() {
    for (const c of this.cleanups) c();
    clearTimeout(this.saveTimer);
    this.host.remove();
  }
}

/** True when this document is the side-by-side page that the plugin serves. */
export function isStudioPage(doc: Document = document): boolean {
  return doc.documentElement?.hasAttribute(STUDIO_ATTR) === true;
}

/** Draws the side-by-side page, unless it is there already. */
export function mountStudio(opts: StudioOptions = {}): Studio | null {
  if (document.querySelector(STUDIO_TAG)) return null;
  const s = new Studio(opts);
  if (typeof ResizeObserver === "function") s.start();
  return s;
}
