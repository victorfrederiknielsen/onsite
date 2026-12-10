// The overlay: one host element with a shadow root, appended to the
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
  DesignBase,
  DiffResponse,
  DockAnchor,
  ExportResponse,
  FlashEvent,
  LiveReply,
  LookEvent,
  LookShot,
  Marks,
  MotionPref,
  OptionValue,
  Prefs,
  RunId,
  Scheme,
  SchemePref,
  ShowChanges,
  TakeId,
  TakeView,
  ThreadState,
  WorkingLogo,
  WsEvents,
} from "@onsite/core";
import { DEFAULT_RUNS_AT_ONCE, MAX_QUEUE, MAX_RUNNING, MAX_TAKES, SRC_ATTR } from "@onsite/core";
import { type Base, pickBase } from "./base.ts";
import { type Client, type Connection, connect, type HotLike, httpClient, viteHot } from "./client.ts";
import { pageContext } from "./context/index.ts";
import { DECK_TAG, deckCss } from "./deck.ts";
import {
  anchorFrom,
  type Box,
  besideBox,
  besideRect,
  DRAG_MIN,
  dockBox,
  dockCenter,
  nearestAnchor,
  neighbour,
  overPanel,
  PANEL_W,
  panelHeight,
  rowOf,
  TIP_GAP,
  TIP_W,
  type Viewport,
} from "./dock.ts";
import { altKey, ENTRANCE, frame, h, isTyping, morphChildren, reducedMotion, setMotion, sleep } from "./dom.ts";
import {
  addMarks,
  askOf,
  asksOf,
  chosenTab,
  type FrameAsk,
  type FramePrefs,
  frameAsks,
  frameLabelsFrom,
  frameMotionFrom,
  frameOutlineFrom,
  isReady,
  showingOf,
  stepTag,
  takeOf,
} from "./frames.ts";
import {
  findMarked,
  foundAgain,
  hasLayout,
  keepSpot,
  type LayerState,
  type ListSpot,
  listSpot,
  otherItem,
  PageLayer,
  stamped,
  stampedAbove,
  stampedBelow,
} from "./layer.ts";
import { Lightbox } from "./lightbox.ts";
import { findStudio, type StudioLink, studioUrl } from "./link.ts";
import { LogoMotion, motionFrom, workingFrom } from "./logo.ts";
import { takeLook } from "./look.ts";
import { MENU_W, SettingsMenu } from "./menu.ts";
import { DockPill } from "./pill.ts";
import { Question } from "./question.ts";
import { type QuickSpot, quickSpot, quickWidth } from "./quick.ts";
import { watchScheme } from "./scheme.ts";
import { settle } from "./settle.ts";
import { held, lower } from "./space.ts";
import { SteadySteps, type StepNow } from "./steady.ts";
import { css, MOTION, reducedCss } from "./styles.ts";
import { barKey, type TakeActions, type TakeBarView, takeBarView } from "./takebar.ts";
import { type Moved, type OptionsBlock, optionsBlock, optionsKey, refineText, type TakeMsgActions } from "./takemsg.ts";
import { askTitleFor } from "./title.ts";
import { IconTip } from "./tooltip.ts";
import { liveReply, NOT_A_HANDLE, renderDock, renderPanel, renderQuick, renderTip, renderToast } from "./views.ts";
import { watchWheel } from "./wheel.ts";
import {
  changeLine,
  coverNote,
  isQuiet,
  liveStepText,
  plural,
  queuedTag,
  staleQuestion,
  staleToast,
  takeName,
} from "./words.ts";

/** The tag of the overlay's host element. */
export const HOST_TAG = "onsite-overlay";

export type Tab = "thread" | "changes" | "export";
export type Mode = "idle" | "select";

export interface MountOptions {
  /** Default: the HTTP client for /__onsite/. */
  client?: Client;
  /** Default: a hot context from Vite's client. Null for none. */
  hot?: HotLike | null | Promise<HotLike | null>;
  /** How long to wait for Vite's update before a flash goes ahead anyway. */
  updateWait?: number;
  /** How long a toast shows, in milliseconds. Default: TOAST_MS. */
  toastMs?: number;
  /**
   * The side-by-side page around this page's frame (link.ts). Default: the
   * one that findStudio() finds. Null for none: a normal page.
   */
  studio?: StudioLink | null;
}

/** How long a toast shows, in milliseconds. */
export const TOAST_MS = 4000;
/**
 * A toast that the pointer or the focus held past its time goes this long
 * after they leave it, in milliseconds; a toast with a shorter time, after
 * that time.
 */
const TOAST_AFTER = 1000;

/** The longest press of Alt that counts as a tap, in milliseconds. */
const TAP_MS = 250;
/** The longest gap between two taps of Alt that toggles the panel, in milliseconds. */
const DOUBLE_TAP_MS = 400;
/** How long Alt is held before the Alt view shows, in milliseconds. */
const ALT_WAIT = 150;
/** The same, while the composer's textarea has the focus, where ⌥↵ pins a comment. */
const ALT_WAIT_TYPING = 400;

/** How long the pointer rests on the dock before its tooltip shows, in milliseconds. */
const TIP_DELAY = 400;
/** The composer's text grows to this height, in pixels, then it scrolls. */
const TEXT_MAX = 120;

/** The viewport's size, without scroll bars. */
function viewport(): Viewport {
  const d = document.documentElement;
  return { w: d?.clientWidth || innerWidth, h: d?.clientHeight || innerHeight };
}

/** True when a box is at least partly inside the viewport. */
function onScreen(r: DOMRect, v: Viewport): boolean {
  return r.bottom > 0 && r.right > 0 && r.top < v.h && r.left < v.w;
}

/**
 * A selection's number and where its element sits in its list: one spot for each length of the list (keepSpot), and the spot at
 * the last placement, to tell when the element shows another item.
 */
interface PinMark {
  id: number;
  spots: ListSpot[];
  last: ListSpot | null;
  /** The stamp had more than one element while the selection showed: the selection is on a list. */
  list: boolean;
}

/** How far up its item's box is, as a list longer than one showed: a list of one cannot tell (listSpot). */
const depthOf = (mark: PinMark) => (mark.spots.find((s) => s.count > 1) ?? mark.last)?.depth ?? 0;

/** A drag of the dock, or of the panel by its header. */
interface Drag {
  pointer: number;
  /** The element that holds the pointer capture. */
  el: HTMLElement;
  from: "dock" | "head";
  x: number;
  y: number;
  moved: boolean;
  /** The anchor that the dock snaps to on release. */
  target: DockAnchor;
}

const EMPTY: ThreadState = {
  entries: [],
  takes: [],
  comments: [],
  asks: [],
  shown: "",
  showing: [],
  running: [],
  seq: 0,
};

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

/** A JSON value that the tab keeps, or `fallback` when it has none. */
function storedJson<T>(k: string, fallback: T): T {
  try {
    const v = store.get(k);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

/** What the person had seen of an ask when they last looked at it: its seq, its runs that had ended and its ready takes. */
interface Seen {
  seq: number;
  done: number;
  ready: string[];
}

/** A per-browser convenience: hints that show once. */
const local = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(`onsite:${k}`);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(`onsite:${k}`, v);
    } catch {
      // Storage is off: the hint shows again next time.
    }
  },
};

export class Overlay {
  readonly host: HTMLElement;
  readonly shadow: ShadowRoot;
  /** The style element of reduced motion's still fallbacks: on while reducedMotion() is true. */
  private readonly reducedStyle: HTMLStyleElement;
  readonly ui: HTMLElement;
  readonly layer: PageLayer;
  readonly client: Client;
  private conn: Connection | null = null;
  /** The side-by-side page around this page's frame, or null on a normal page (link.ts). */
  readonly studio: StudioLink | null;
  /**
   * In the side-by-side page: the host of the panel in the studio's chat
   * column, its shadow root and its style of reduced motion. The UI layer
   * (the panel, the menu, the toast, the tooltips) lives there; the page
   * layer, the quick chat and the question card stay in this page.
   */
  private readonly deck: { host: HTMLElement; shadow: ShadowRoot; reduced: HTMLStyleElement } | null = null;
  /** Removes the listeners on the studio's window while the panel is docked (mountDeck). */
  private readonly topOff: Array<() => void> = [];

  // The server's state.
  thread: ThreadState = EMPTY;
  /** The reply so far of each working run, by run. */
  live = new Map<RunId, string>();
  pref: SchemePref = "auto";
  pageScheme: Scheme = "light";
  changes: ChangesView | null = null;
  /** The dock is hidden (Prefs.hidden). A double tap of Alt still opens the panel. */
  hidden = false;
  /** The model the person chose (Prefs.model); undefined for the plugin's default. */
  model: string | undefined = undefined;
  /** The composer's default number of takes (Prefs.takes). */
  takes = 1;
  /** The runs that work at once (Prefs.runsAtOnce). More asks wait in the queue. */
  runsAtOnce = DEFAULT_RUNS_AT_ONCE;
  /** When a run's take shows in the page (Prefs.showChanges). */
  showChanges: ShowChanges = "live";
  /** The design base for new asks (Prefs.designBase); undefined for Off. */
  designBase: DesignBase | undefined = undefined;
  /** How the logo moves while a run works (Prefs.working). The tab keeps it too, for the first render. */
  working: WorkingLogo = workingFrom(store.get("working"));
  /** The Motion setting (Prefs.motion): reducedMotion() and `data-motion` follow it. The tab keeps it too. */
  motion: MotionPref = motionFrom(store.get("motion"));
  /**
   * The frame settings (Prefs.frameMotion, frameOutline and frameLabels).
   * The tab keeps them too, so the first render draws the frames as set.
   */
  framePrefs: FramePrefs = {
    motion: frameMotionFrom(store.get("frame-motion")),
    outline: frameOutlineFrom(store.get("frame-outline")),
    labels: frameLabelsFrom(store.get("frame-labels")),
  };

  // The person's state in this tab.
  open = store.get("open") === "1";
  /**
   * "Hide Onsite" (⌥H): every part of Onsite hides, so the person sees the
   * page as it is, but the dock, small and faded. Runs go on. It lasts for
   * the tab until the person shows Onsite again. Not the same as `hidden`,
   * the setting that hides only the icon.
   */
  hideAll = store.get("hide-all") === "1";
  tab: Tab = (store.get("tab") as Tab | null) ?? "thread";
  mode: Mode = "idle";
  pins: Element[] = [];
  /**
   * The quick chat is open (quick.ts): an Alt-click with the panel closed
   * opened it. It shows while the panel is closed and the selection holds
   * an element.
   */
  quick = false;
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
  /**
   * The toast that shows. Each toast has a new id. With the icon, the dock
   * grows into a pill that holds it (pill.ts); a new toast gives the
   * pill its words. With the icon hidden, it slides in at the bottom centre.
   */
  toast: { text: string; undo?: ChangeId; id?: number } | null = null;
  /** The person's anchor for the dock and the panel, kept in prefs. */
  saved: DockAnchor = anchorFrom(store.get("dock"));
  /** Where the dock shows now: the saved anchor, or for a while one that keeps the panel off the person's targets. */
  anchor: DockAnchor = this.saved;
  /** The dock's tooltip shows. */
  tip = false;
  drag: Drag | null = null;

  // The page layer's state.
  /** The element that a click selects now. It starts at the stamped element under the pointer; ↑ and ↓ move it. */
  hover: Element | null = null;
  /** The stamped element under the pointer. While the pointer stays on it, a hover that ↑ or ↓ moved stays. */
  private hoverBase: Element | null = null;
  /** The elements that ↑ left, newest last, so ↓ goes back down the same way. */
  private climbed: Element[] = [];
  /** Where the pointer was at its last move on the page, with Alt held or not, for the hover after a scroll. */
  private pointer: { x: number; y: number; alt: boolean; ours: boolean } | null = null;
  private rehoverId = 0;
  alt: "off" | "held" | "pinned" = "off";
  altMarks: AltMarks | null = null;
  altMenu = "";

  // The frames of asks (frames.ts).
  /** What the open takes change, for the frames. */
  frameMarks: AltMarks | null = null;
  /** What each run's writes flashed as they landed. */
  readonly liveMarks = new Map<RunId, Marks>();
  /**
   * The ask that the person selected: the panel shows its chat. "" when
   * none is: the panel shows the list of asks.
   */
  askId: RunId | "" = store.get("ask") ?? "";
  /** The take bar's list of versions is open. */
  versionList = false;
  /** The take messages that the person opened: their notes show, though their takes do not. */
  readonly openNotes = new Set<TakeId>();
  /**
   * The take whose refine chip the person dropped: while the ask shows
   * it, the next message asks for new takes. It counts only while that
   * take shows: another take that shows brings the chip back (refines).
   */
  refineDropped: TakeId | "" = "";
  /** The options of the shown take, in its take message: they last across renders (takemsg.ts). */
  private options: OptionsBlock | null = null;
  /** A render waits for the next frame, after an option moved. */
  private renderFrame = 0;
  /** What the take bar asks the overlay to do. */
  readonly takeActs: TakeActions = {
    show: (t) => void this.show(t),
    toggleOriginal: (ask) => this.toggleOriginal(ask),
    keep: (t) => void this.keep(t),
    skip: (t) => void this.skip(t),
    again: (t) => void this.again(t),
    cancel: (run) => void this.cancel(run),
    toggleVersions: (open) => {
      this.versionList = open ?? !this.versionList;
      this.render();
    },
  };
  /** What a take message asks the overlay to do. */
  readonly takeMsgActs: TakeMsgActions = {
    show: (t) => void this.show(t.id),
    toggle: (t) => {
      if (this.openNotes.has(t.id)) this.openNotes.delete(t.id);
      else this.openNotes.add(t.id);
      // A click in the panel never moves the thread.
      this.holdScroll = true;
      this.render();
    },
  };
  /** The take of each ask that the person showed last. Original toggles back to it (frames.ts, chosenTab). */
  readonly picked = new Map<RunId, TakeId>();
  /** The version of each take that the person showed last, by the take's line. */
  readonly linePick = new Map<TakeId, TakeId>();
  /** What the person had seen of each ask when they last looked at it: the label's dot shows news after that. */
  private seen = new Map<RunId, Seen>(Object.entries(storedJson<Record<string, Seen>>("seen", {})));
  /** The tab had no record of seen asks: the first state counts as seen. */
  private seenNew = store.get("seen") === null;
  /** The ask of each keep, skip and undo that this tab made, so its line shows in that ask's chat. */
  private readonly changeAsks = new Map<string, RunId>(
    Object.entries(storedJson<Record<string, RunId>>("changes", {})),
  );
  /**
   * The ask that the quick chat sends to: "" starts a new ask. It is set
   * when the person chose "Refine … instead".
   */
  quickAsk: RunId | "" = "";
  /** The ask whose frame holds the quick chat's element: the quick chat offers to refine it. */
  quickNear: RunId | "" = "";
  /**
   * What the page showed before "Show the original everywhere":
   * the shown takes in run order, and the take shown last. Null when there
   * is nothing to go back to.
   */
  beforeOriginal: { showing: TakeId[]; shown: TakeId | "" } | null = null;

  /** Keys of the thread lines already drawn, so only new lines animate in. */
  readonly drawn = new Set<string>();
  /** The textarea lives across renders, so focus and typing survive them. */
  readonly textarea: HTMLTextAreaElement;
  /** Holds the dock and the panel. A drag moves it as one. */
  readonly mover: HTMLElement;
  /** The quiet ring at the anchor that a drag will snap to. */
  readonly hint: HTMLElement;
  /** Holds the toast while the icon is hidden. */
  readonly extras: HTMLElement;
  /** The toast's pill at the dock. */
  readonly pill: DockPill;
  /** The logo's motion while a run works. */
  readonly logo: LogoMotion;
  /** The dock's tooltip lives across renders. */
  readonly tipEl: HTMLElement;
  /** The menu on the Onsite button (menu.ts). */
  readonly menu: SettingsMenu;
  /** Holds the quick chat's card. */
  readonly quickBox: HTMLElement;
  /** The tooltip of the composer's icon buttons (tooltip.ts). */
  readonly iconTip: IconTip;
  /** The question card (question.ts): asks before a stale take shows. */
  readonly question: Question;

  /** A state from the server arrived since the mount. */
  private stateSeen = false;
  /** The first state looked for an ask to open after a page load. */
  private stateSeenAsk = false;
  /** Draws the panel again each second while the list of asks shows a run's time. */
  private listTimer = 0;
  /** What the working runs do now, as the step lines say it: they draw again when it changes. */
  private nowKey = "";
  private nowTimer = 0;
  /** The step words of each working run, held steady (steady.ts): the chat's line and the frame's label read them. */
  private readonly steady = new SteadySteps();
  private stepWords: ReadonlyMap<RunId, string> = new Map();
  /** Draws again when a held step phrase may give way to newer words. */
  private holdTimer = 0;
  private wasOpen = false;
  /** The panel's view at the last render: "" when the panel was closed. */
  private viewWas: Tab | "" = "";
  /** Where the thread was when the person opened Changes or Export over it, so Back finds it there. */
  private threadScroll: { top: number; stick: boolean } | null = null;
  /** The next render keeps the thread's scroll as it is: a click in the panel never moves the thread. */
  private holdScroll = false;
  /** The newest ask when the person sent one from the panel: the thread glides to the new ask when it shows. Null when none waits. */
  private sentAfter: string | null = null;
  /** The animation frame of the thread's glide to a new ask (glideDown), or 0. */
  private glide = 0;
  /** Removes the glide's listeners for the person's own scroll. */
  private glideEnd = () => {};
  private toastId = 0;
  private quickWas = false;
  /**
   * Each selection: its number, the key of its outline, and where its
   * element sits in its list, to find it again. A selection
   * whose element is found again moves to the new element.
   */
  private readonly pinMarks = new WeakMap<Element, PinMark>();
  private nextPin = 1;
  /** The quick chat hid while its text had the focus: the focus comes back with it. */
  private quickRefocus = false;
  /** The side of its element that the quick chat opened on: it keeps that side while it fits. */
  private quickSide: { el: Element; side: QuickSpot["side"] } | null = null;
  private tipTimer = 0;
  /** The timer of a snap that runs. The dock and the panel are not drawn again until it ends. */
  private snapTimer = 0;
  /** A render came while a drag or a snap ran: draw again when it ends. */
  private stale = false;
  /** A drag of the dock ended: the click that follows does not open the panel. */
  private noClick = false;
  /** The render puts the focus back on a new dock: that is not a new focus. */
  private refocusing = false;
  private altTimer = 0;
  private altAlone = false;
  /** When Alt went down, and when the last tap of Alt alone ended, for the double tap. */
  private altDownAt = 0;
  private lastTapAt = 0;
  private toastTimer = 0;
  private readonly toastMs: number;
  /** When the toast's time is over (Date.now). */
  private toastDue = 0;
  /** The pointer or the focus is on the toast: it stays until they leave. */
  private readonly toastHeld = { pointer: false, focus: false };
  private copyTimer = 0;
  private changesTimer = 0;
  private exportTimer = 0;
  private frameTimer = 0;
  private stopScheme: () => void = () => {};
  private recheckScheme: () => void = () => {};
  private update: { promise: Promise<void>; done: () => void } | null = null;
  private flashes: Promise<void> = Promise.resolve();
  /** The full view of a look's picture. */
  readonly lightbox = new Lightbox();
  /** The HMR updates that Vite started to apply and has not applied yet. */
  private updating = 0;
  /** The looks that wait for the updates in flight. */
  private updated: Array<() => void> = [];
  /** The looks of this tab, one after the other. */
  private looking: Promise<void> = Promise.resolve();
  private readonly updateWait: number;
  private readonly cleanups: Array<() => void> = [];

  constructor(opts: MountOptions = {}) {
    this.client = opts.client ?? httpClient();
    this.studio = opts.studio === undefined ? findStudio() : opts.studio;
    if (this.studio) {
      // The panel's host goes into the studio's chat column, so it is made by the studio's document.
      const host = this.studio.column.ownerDocument.createElement(DECK_TAG);
      host.setAttribute("data-onsite-deck", "");
      host.style.cssText = "display:block;position:relative;width:100%;height:100%;margin:0;padding:0;border:0;";
      const shadow = host.attachShadow({ mode: "open" });
      const reduced = h("style", { "data-reduced": "", media: "not all" }, reducedCss);
      shadow.append(h("style", null, css + deckCss), reduced);
      this.deck = { host, shadow, reduced };
      // The docked panel is always open. The tab's own open state stays for the normal page.
      this.open = true;
    }
    this.updateWait = opts.updateWait ?? 1000;
    this.toastMs = opts.toastMs ?? TOAST_MS;
    this.host = document.createElement(HOST_TAG);
    this.host.setAttribute("data-onsite-overlay", "");
    // The host itself takes no room. It sits at the document's top-left corner, so the page
    // layer scrolls with the page (space.ts); the dock, the panel and the rest are fixed.
    // The browser's scroll anchoring never picks one of the overlay's boxes.
    this.host.style.cssText =
      "position:absolute;top:0;left:0;width:0;height:0;margin:0;padding:0;border:0;z-index:2147483647;display:block;overflow-anchor:none;";
    this.shadow = this.host.attachShadow({ mode: "open" });
    // The still fallbacks follow the Motion setting: render turns them on and off.
    this.reducedStyle = h("style", { "data-reduced": "", media: "not all" }, reducedCss);
    this.shadow.append(h("style", null, css), this.reducedStyle);
    this.layer = new PageLayer(this.host, () => this.layerState(), {
      show: (t) => void this.show(t),
      selectAsk: (ask) => this.selectAsk(ask),
      hideTakes: (takes) => void this.hideTakes(takes),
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
      // The quick chat follows its element as the page scrolls and changes. A selected
      // element that React replaced is found again first: the draw then places again.
      // The render also gives the chips their selection's element now.
      // The hover follows the page under a pointer that stands still (rehover).
      positioned: () => {
        // A placement can come after destroy(): the overlay is off the page then, and renders nothing.
        if (this.refindPins() && this.host.isConnected) this.render();
        else this.placeQuick();
        this.rehover();
      },
    });
    this.ui = h("div", { class: this.deck ? "ui docked" : "ui", "data-layer": "ui" });
    this.mover = h("div", { class: "mover", "data-mover": "" });
    this.quickBox = h("div", { "data-quickbox": "" });
    this.hint = h("div", { class: "snaphint", hidden: true, "aria-hidden": "true", "data-snaphint": "" });
    this.extras = h("div", null);
    // The pointer or the focus on the toast keeps it. The pill has the same hold for the focus (pill.ts).
    this.extras.addEventListener("pointerenter", () => this.holdToast("pointer", true));
    this.extras.addEventListener("pointerleave", () => this.holdToast("pointer", false));
    this.extras.addEventListener("focusin", () => this.holdToast("focus", true));
    this.extras.addEventListener("focusout", () => this.holdToast("focus", false));
    // The pill and the dock, its logo, are one shape: the pointer on either keeps the toast. A move between them is no leave.
    const onPill = (t: EventTarget | null) => t instanceof Element && t.closest(".dock, .dockpill") !== null;
    this.mover.addEventListener("pointerover", (e) => {
      if (onPill(e.target)) this.holdToast("pointer", true);
    });
    this.mover.addEventListener("pointerout", (e) => {
      if (onPill(e.target) && !onPill(e.relatedTarget)) this.holdToast("pointer", false);
    });
    this.pill = new DockPill(this.mover, {
      hold: (kind, on) => this.holdToast(kind, on),
      // The pill goes with the focus in it: the focus goes to the dock, and its tooltip stays away.
      refocus: () => {
        this.refocusing = true;
        this.mover.querySelector<HTMLElement>("[data-dock]")?.focus({ preventScroll: true });
        this.refocusing = false;
      },
    });
    // After a switch to Pulse during a run, the dot pulses once the brackets rest.
    this.logo = new LogoMotion(this.shadow, undefined, () => this.render());
    // The corners of a frame whose run works move with the logo, on its clock.
    this.logo.follow({ draw: (p) => this.layer.setPlaces(p), active: () => this.layer.cornersMove() });
    setMotion(this.motion);
    this.tipEl = renderTip();
    this.menu = new SettingsMenu(this);
    this.question = new Question(this.shadow, viewport);
    this.iconTip = new IconTip(this.ui);
    // The quick chat sits beside its element, so it scrolls with the page too (space.ts).
    const quickSpace = this.layer.space(this.quickBox, () => this.quickEl());
    // Docked, the quick chat and the question card stay with the page: they sit beside its elements.
    const pageUi = this.deck ? h("div", { class: "ui", "data-layer": "page-ui" }) : this.ui;
    pageUi.append(quickSpace);
    this.ui.append(this.mover, this.hint, this.menu.el, this.extras);
    pageUi.append(this.question.el);
    this.ui.append(this.iconTip.el, this.lightbox.el);
    this.shadow.append(this.layer.area, pageUi);
    this.deck?.shadow.append(this.ui);
    // An entrance plays once: its class goes when it ends, so a later change to the element cannot play it again.
    const settle = (e: Event) => {
      if (e.target instanceof Element) e.target.classList.remove(...ENTRANCE);
    };
    this.ui.addEventListener("animationend", settle);
    this.ui.addEventListener("animationcancel", settle);
    // The wheel over a part with nothing to scroll goes on to the page.
    this.cleanups.push(watchWheel(this.shadow));
    this.textarea = h("textarea", { rows: 1 });
    this.textarea.addEventListener("input", () => {
      this.draft = this.textarea.value;
      this.renderComposerState();
      // The text grows the box, and the quick chat above an element moves up with it.
      this.fitText();
      if (this.quick) this.placeQuick();
    });
    this.textarea.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        if (this.quick && e.shiftKey) this.expandQuick();
        else void this.send();
      } else if (e.altKey) {
        // ⌥↵ pins the text as a comment. Alt here is part of a shortcut: onKey
        // already made sure it is no tap, and the Alt view must not stay.
        e.preventDefault();
        this.dropAltView();
        void this.pinComment();
      }
    });
    (document.documentElement ?? document.body).append(this.host);
    this.mountDeck();

    const env = {
      doc: document,
      host: this.host,
      point: () => dockCenter(this.anchor, viewport()),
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
        if (!this.thread.running.includes(e.run)) return;
        this.live.set(e.run, e.text);
        this.putNow(e);
        this.renderLive(e.run);
        this.checkNow();
      },
      flash: (e) => this.onFlash(e),
      afterUpdate: () => this.afterUpdate(),
      beforeUpdate: () => {
        this.updating++;
      },
      look: (e) => this.onLook(e),
      error: (e) => this.showToast(`Onsite did not answer: ${e.message}`),
    });
    try {
      const prefs = await this.client.call("GET prefs", {});
      this.pref = prefs.scheme;
      this.hidden = prefs.hidden === true;
      this.model = prefs.model || undefined;
      this.takes = clampTakes(prefs.takes);
      this.runsAtOnce = clampRuns(prefs.runsAtOnce);
      this.showChanges = prefs.showChanges === "end" ? "end" : "live";
      this.designBase = prefs.designBase || undefined;
      this.keepMotion(prefs);
      // The composer starts at the default, unless the person changed it already.
      if (this.count === 1) this.count = this.takes;
      const dock = anchorFrom(prefs.dock);
      if (dock !== this.saved && !this.drag) {
        this.saved = dock;
        store.set("dock", dock);
        this.anchor = dock;
      }
      this.render();
      // The scheme follows the page under the dock, which may sit elsewhere now.
      this.recheckScheme();
    } catch {
      // The defaults stay: auto, and the anchor this tab had.
    }
  }

  // ─── The side-by-side page ───────────────────────────────────────────

  /** True when the panel is docked in the side-by-side page's chat column. */
  get docked(): boolean {
    return this.deck !== null;
  }

  /** The shadow root that holds the UI layer: the deck's when docked, else the overlay's own. */
  get uiRoot(): ShadowRoot {
    return this.deck?.shadow ?? this.shadow;
  }

  /**
   * Puts the panel's host in the studio's chat column, and listens to the
   * studio's window: the keys work with the focus there too, such as in
   * the panel's text. When this page unloads, such as on a full reload or a
   * navigation in the frame, unmountDeck takes both away: they belong to
   * this page. The next page's overlay mounts its own.
   */
  private mountDeck() {
    const deck = this.deck;
    const studio = this.studio;
    if (!deck || !studio || deck.host.isConnected) return;
    studio.column.append(deck.host);
    studio.docked(deck.host);
    const top = studio.win;
    const onTop = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, capture = true) => {
      top.addEventListener(type, fn, capture);
      this.topOff.push(() => top.removeEventListener(type, fn, capture));
    };
    onTop("keydown", (e) => this.onKey(e));
    onTop("keyup", (e) => this.onKeyUp(e));
    onTop("pointerdown", (e) => this.onDown(e));
    onTop("mousedown", (e) => this.onDown(e));
    onTop("blur", () => this.onBlur(), false);
    onTop("resize", () => this.place(), false);
  }

  /** Takes the panel's host out of the studio's chat column, and stops listening to the studio's window. */
  private unmountDeck() {
    for (const off of this.topOff.splice(0)) off();
    if (!this.deck?.host.isConnected) return;
    this.deck.host.remove();
    this.studio?.docked(null);
  }

  /** Opens this page in the side-by-side page; in it, opens the frame's page as the normal page. */
  sideBySide() {
    this.menu.close();
    if (this.studio) this.studio.leave();
    else location.assign(studioUrl(location));
  }

  /** Reads the state again, as on a reconnect. */
  refresh() {
    return this.conn?.refresh() ?? Promise.resolve();
  }

  // ─── State from the server ───────────────────────────────────────────

  private onState(state: ThreadState) {
    const before = this.thread;
    // A state from an older server has no asks: each run is its own ask.
    const s = state.asks?.length || !state.entries.length ? state : { ...state, asks: asksOf(state) };
    this.thread = s;
    this.sayStale(before, s);
    // Each shown take is its ask's chosen take, and its line's chosen version, wherever the switch came from.
    for (const id of showingOf(s)) {
      const t = s.takes.find((x) => x.id === id);
      if (!t) continue;
      this.picked.set(askOf(s, t.of), t.id);
      this.linePick.set(t.line, t.id);
    }
    // The reply so far of each working run: the longer of the state's and the text events'.
    for (const run of [...this.live.keys()]) if (!s.running.includes(run)) this.live.delete(run);
    for (const l of s.live ?? []) {
      if (!s.running.includes(l.run)) continue;
      const had = this.live.get(l.run);
      if (had === undefined || l.text.length >= had.length) this.live.set(l.run, l.text);
    }
    // Drop what points at things that are gone.
    this.chosen = this.chosen.filter((id) => s.comments.some((c) => c.id === id && !c.resolved));
    if (this.openComment && !s.comments.some((c) => c.id === this.openComment && !c.resolved)) this.openComment = "";
    const takesChanged =
      before.shown !== s.shown ||
      showingOf(before).join(" ") !== showingOf(s).join(" ") ||
      JSON.stringify(before.takes.map(stateOf)) !== JSON.stringify(s.takes.map(stateOf));
    if (takesChanged && this.alt !== "off") void this.loadMarks();
    if (takesChanged) this.diff = null;
    // A new tab has seen every ask so far: only news after now shows a dot.
    if (this.seenNew) {
      this.seenNew = false;
      for (const a of s.asks ?? []) this.markSeen(a.id);
    }
    this.lookedAt();
    // An ask that the person opened on another page opens here after the load.
    const go = store.get("openask");
    if (go !== null && !this.stateSeenAsk) {
      this.stateSeenAsk = true;
      store.set("openask", null);
      if ((s.asks ?? []).some((a) => a.id === go)) queueMicrotask(() => this.goToAsk(go));
    }
    if (takesChanged || s.running.join(" ") !== before.running.join(" ") || writes(s) !== writes(before))
      this.loadFrameMarksSoon();
    this.render();
    this.checkNow(false);
    this.loadChangesSoon();
    if (this.open && this.tab === "export") this.loadExportSoon();
  }

  /**
   * The server showed the original for a run because its shown take went
   * stale: say why, once. The first state compares with the takes that
   * this tab showed before a reload, since a restart of the dev server
   * reloads the page. Each run counts on its own.
   */
  private sayStale(before: ThreadState, s: ThreadState) {
    const prev = this.stateSeen ? showingOf(before) : (store.get("shown") ?? "").split(" ").filter(Boolean);
    this.stateSeen = true;
    const now = showingOf(s);
    store.set("shown", now.join(" ") || null);
    // The person's own switch to the original is no news.
    if (this.busy === "show") return;
    const gone = prev.filter((id) => !now.includes(id));
    const t = s.takes.find((x) => gone.includes(x.id) && x.state === "open" && x.stale?.length);
    if (t) this.showToast(staleToast(t));
  }

  /** A write of the shown take landed: wait for Vite's update, then flash. */
  private onFlash(e: FlashEvent) {
    // The run's frame grows by the elements of each write as it lands.
    const run =
      this.thread.takes.find((t) => t.id === e.take)?.of ??
      this.thread.running.find((r) => takeOf(r, this.thread.takes, e.take)) ??
      "";
    if (run) {
      const m = this.liveMarks.get(run) ?? { stamps: [], selectors: [] };
      addMarks(m, e.marks);
      this.liveMarks.set(run, m);
    }
    const wait = this.waitUpdate();
    this.flashes = this.flashes
      .then(async () => {
        await wait;
        // React renders a moment after Vite's update.
        await sleep(60);
        await frame();
        await frame();
        this.layer.draw();
        const ask = run ? this.askOf(run) : "";
        if (this.layer.flash(e.marks, ask) === 0) {
          await sleep(250);
          this.layer.flash(e.marks, ask);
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
    this.updating = Math.max(0, this.updating - 1);
    if (this.updating === 0) for (const go of this.updated.splice(0)) go();
    this.recheckScheme();
    this.layer.draw();
    if (this.alt !== "off") void this.loadMarks();
    this.loadFrameMarksSoon();
  }

  // ─── Looks ───────────────────────────────────────────────────────────

  /**
   * The core asks for a look: this tab draws the page and answers, one look
   * at a time. An overlay in a frame, such as the app inside another page,
   * never answers: the top page is what the person sees. The frame of the
   * side-by-side page is the exception: it is the app, and the studio
   * around it does not answer.
   */
  private onLook(e: LookEvent) {
    if (window.top !== window.self && !this.studio) return;
    this.looking = this.looking.then(() => this.answerLook(e)).catch(() => undefined);
  }

  /**
   * Draws the page for a look and posts the pictures. A hidden tab says so
   * and draws nothing. Before it draws, the updates in flight land, and
   * the app settles: no change in its DOM for SETTLE_QUIET_MS, or
   * SETTLE_MAX_MS at most (settle.ts). So a page that still loads, or
   * that React still renders, does not show half drawn. When the drawing
   * fails, the tab does not answer: the core's wait ends the look.
   */
  private async answerLook(e: LookEvent) {
    if (document.visibilityState === "hidden") {
      await this.client.call("POST look", { id: e.id, skipped: "hidden" }).catch(() => undefined);
      return;
    }
    if (this.updating > 0) {
      await Promise.race([new Promise<void>((ok) => this.updated.push(ok)), sleep(2000)]);
    }
    await settle(this.host);
    await frame();
    await frame();
    let pictures: Awaited<ReturnType<typeof takeLook>>;
    try {
      pictures = await takeLook({ host: this.host, home: this.shadow }, e.stamps);
    } catch (err) {
      console.warn("Onsite could not draw the page for the agent:", err);
      return;
    }
    // Another tab may have answered first: the core then refuses this answer.
    await this.client.call("POST look", { id: e.id, ...pictures }).catch(() => undefined);
  }

  /** Opens a look's picture in the full view. */
  openShot(shots: readonly LookShot[], at: number, from?: HTMLElement | null) {
    this.lightbox.open(shots, at, from);
  }

  // ─── Page events ─────────────────────────────────────────────────────

  private isOurs(e: Event): boolean {
    const path = e.composedPath();
    return path.includes(this.host) || (this.deck !== null && path.includes(this.deck.host));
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
    // The pointer left the window: no frame is hovered.
    on(
      "mouseout",
      (e) => {
        if (!e.relatedTarget) this.layer.pointerAt(null);
      },
      { capture: true, passive: true },
    );
    on("pointerdown", (e) => this.onDown(e));
    on("mousedown", (e) => this.onDown(e));
    on("click", (e) => this.onClick(e));
    on("keydown", (e) => this.onKey(e));
    on("keyup", (e) => this.onKeyUp(e));
    on("blur", () => this.onBlur(), { capture: false });
    // Docked: the panel leaves the studio's column when this page unloads, and comes back
    // when the browser shows this page again from its cache.
    if (this.deck) {
      on("pagehide", () => this.unmountDeck(), { capture: false });
      on(
        "pageshow",
        (e) => {
          if (e.persisted) this.mountDeck();
        },
        { capture: false },
      );
    }
    on("scroll", () => this.onScroll(), { capture: true, passive: true });
    on("resize", () => {
      // The dock and the panel keep their corner. The page layer places at once, so the panel and the drawings move in the same frame.
      this.place();
      this.layer.position();
      this.placePill();
      this.recheckScheme();
    });
    // A CSS transition or keyframe animation moves elements with no change to the DOM: the layer follows it.
    for (const type of [
      "transitionrun",
      "transitionend",
      "transitioncancel",
      "animationstart",
      "animationend",
      "animationcancel",
    ] as const)
      on(type, (e) => this.layer.follow(e), { capture: true, passive: true });
    const mo = new MutationObserver(() => this.layer.schedule());
    // The whole page, with <head>, where a CSS update lands.
    mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    // The overlay's own parts, such as the chips that a moved option adds to the composer.
    mo.observe(this.shadow, { subtree: true, childList: true, characterData: true });
    this.cleanups.push(() => mo.disconnect());
    // A slow safety net for layout changes that no event or observer names.
    const t = setInterval(() => {
      if (this.layer.busy()) this.layer.schedule();
    }, 500);
    this.cleanups.push(() => clearInterval(t));
    // With Motion at System, a change of the system's setting applies at once.
    try {
      const mql = matchMedia("(prefers-reduced-motion: reduce)");
      const change = () => this.render();
      mql.addEventListener("change", change);
      this.cleanups.push(() => mql.removeEventListener("change", change));
    } catch {
      // No matchMedia: the next render reads the setting.
    }
  }

  private picking(e: MouseEvent): boolean {
    // While Onsite is hidden, the pointer never picks: the page gets every press.
    return !this.hideAll && (this.mode !== "idle" || e.altKey);
  }

  private onMove(e: MouseEvent) {
    this.pointer = { x: e.clientX, y: e.clientY, alt: e.altKey, ours: this.isOurs(e) };
    // A frame's label shows on hover: over the page or the layer's own parts, not over the panel or the dock.
    const onPage = !this.pointer.ours || e.composedPath().includes(this.layer.root);
    this.layer.pointerAt(onPage ? { x: e.clientX, y: e.clientY } : null);
    if (this.pointer.ours) return;
    this.hoverOn(this.picking(e) ? stamped(e.target) : null);
  }

  /** Hovers the stamped element under the pointer, or nothing. */
  private hoverOn(base: Element | null) {
    // A move inside the same element keeps a hover that ↑ or ↓ moved.
    if (base && base === this.hoverBase && this.hover) return;
    this.hoverBase = base;
    this.climbed = [];
    if (base !== this.hover) {
      this.hover = base;
      this.layer.draw();
    }
  }

  /**
   * The page or a scroll area in it scrolled. The drawings move with it.
   * The page also moved under a pointer that stood still: on the next
   * frame, the hover takes the element that is under the pointer now (B7).
   */
  private onScroll() {
    this.layer.scrolled();
    if (this.rehoverId) return;
    this.rehoverId = requestAnimationFrame(() => {
      this.rehoverId = 0;
      this.rehover();
    });
  }

  /**
   * While the pointer picks, the hover takes the stamped element under the
   * pointer now, also when the pointer stands still (B7). The page
   * moves under it on a scroll, a DOM change such as an item added at the
   * top of a list, or a motion: each placement of the layer checks again.
   * So an Alt-click selects the element that the hover box shows.
   */
  private rehover() {
    const p = this.pointer;
    if (!p || p.ours || (this.mode === "idle" && !p.alt) || this.hideAll || !this.host.isConnected) return;
    if (typeof document.elementFromPoint !== "function") return;
    const hit = document.elementFromPoint(p.x, p.y);
    // Over the overlay's own parts the hover stays, as on a move.
    if (!hit || hit === this.host) return;
    this.hoverOn(stamped(hit));
  }

  /**
   * While the pointer picks, ↑ moves the hover to the stamped element around
   * it, and ↓ moves it back down the same way, or else to the first stamped
   * element inside it. So an element that the pointer cannot reach on its
   * own, such as a wrapper exactly the size of its child, can be selected.
   * Outside Select mode, the arrows need Alt. In a text field, the arrows
   * stay with the field, also with Alt: Alt+↑ moves the caret there.
   * Returns true when it takes the key: also at the top or the bottom, so
   * the page does not scroll.
   */
  private climb(e: KeyboardEvent): boolean {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return false;
    if (!this.hover?.isConnected || e.metaKey || e.ctrlKey || e.shiftKey || this.hideAll) return false;
    if (this.typing() || (!e.altKey && this.mode === "idle")) return false;
    let next: Element | null;
    if (e.key === "ArrowUp") {
      next = stampedAbove(this.hover);
      if (next) this.climbed.push(this.hover);
    } else {
      next = this.climbed.pop() ?? stampedBelow(this.hover);
    }
    if (next) {
      this.hover = next;
      this.layer.draw();
    }
    return true;
  }

  /** True when the focus is in a text field, of the app or of the overlay. */
  private typing(): boolean {
    const a = this.activeInside();
    // No `instanceof`: docked, the field may be in the studio's document.
    return a !== null && ((a as HTMLElement).isContentEditable === true || a.matches("input, textarea, select"));
  }

  /** In Select mode and on an Alt-click, a press on the page goes to the overlay, not the app. */
  private onDown(e: MouseEvent) {
    // A press outside the menu and the buttons that open it closes the menu.
    if (
      this.menu.open &&
      !e
        .composedPath()
        .some((n) => n === this.menu.el || (n instanceof Element && n.matches("[data-dock], [data-menu-button]")))
    )
      this.menu.close();
    if (this.isOurs(e) || !this.picking(e) || !stamped(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  private onClick(e: MouseEvent) {
    // While Onsite is hidden, a click on the page is the app's: the hidden quick chat and comment stay as they are.
    if (this.isOurs(e) || this.hideAll) return;
    if (this.openComment) {
      this.openComment = "";
      this.layer.draw();
    }
    // A plain click on the page closes the quick chat, and the app gets the click.
    if (this.quick && !this.picking(e)) return this.closeQuick();
    if (!this.picking(e)) return;
    // After ↑ or ↓, a click on the same element selects the element that the hover moved to.
    const at = stamped(e.target);
    const el = at && at === this.hoverBase && this.hover?.isConnected ? this.hover : at;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    this.altAlone = false;
    this.togglePin(el);
  }

  /**
   * Adds an element to the selection, or leaves it out. With the panel
   * closed, the quick chat holds the selection; it closes when the last
   * element goes.
   */
  togglePin(el: Element) {
    // A chip drawn before its selection was found again holds the old element: it names the same selection.
    const mark = this.pinMarks.get(el);
    const i = this.pins.findIndex((p) => p === el || (mark !== undefined && this.pinMarks.get(p) === mark));
    if (i >= 0) this.pins.splice(i, 1);
    else {
      // The item of a gone selection takes that selection back, not a second one.
      const back = this.pins.findIndex((p) => !p.isConnected && this.ownItem(p, el));
      if (back >= 0) {
        const old = this.markOf(this.pins[back]!);
        this.pins[back] = el;
        this.pinMarks.set(el, old);
        const now = listSpot(el, this.host, depthOf(old));
        if (now) this.noteSpot(old, now);
      } else {
        this.pins.push(el);
        this.pinMarks.set(el, this.newMark(el));
      }
    }
    if (!this.open) {
      const was = this.quick;
      this.quick = this.pins.length > 0;
      // An element inside the frame of an ask with takes: the quick chat offers to refine that ask instead.
      if (!was && this.quick) {
        const near = this.layer.frameOf(el);
        const f = near ? this.frames().find((x) => x.ask === near) : undefined;
        this.quickNear = f && f.takes.length > 0 ? near : "";
        this.quickAsk = "";
      }
      if (!this.quick) {
        this.quickNear = "";
        this.quickAsk = "";
      }
      this.setTip(false);
      this.menu.close();
    }
    this.render();
    if (this.quick) this.textarea.focus({ preventScroll: true });
  }

  /** Closes the quick chat. The selection clears; the draft stays for the next one. */
  closeQuick() {
    if (!this.quick) return;
    this.quick = false;
    this.quickAsk = "";
    this.quickNear = "";
    this.pins = [];
    this.hover = null;
    this.render();
  }

  /**
   * Moves the quick chat into the panel: the draft, the selection and the
   * number of takes come along. The panel shows the chat of the ask that
   * the quick chat sent to, or the list of asks for a new ask.
   */
  expandQuick() {
    this.setAsk(this.quickAsk);
    this.quick = false;
    this.quickAsk = "";
    this.quickNear = "";
    this.setOpen(true);
  }

  /** "Refine Budget instead" in the quick chat: it sends to that ask; "" goes back to a new ask. */
  setQuickAsk(ask: RunId | "") {
    this.quickAsk = ask;
    this.render();
    this.textarea.focus({ preventScroll: true });
  }

  /** A selection's number and spot. A selection made with no mark, such as by a test, gets one now. */
  private markOf(el: Element): PinMark {
    let mark = this.pinMarks.get(el);
    if (!mark) {
      mark = this.newMark(el);
      this.pinMarks.set(el, mark);
    }
    return mark;
  }

  /** The mark of a new selection on an element. */
  private newMark(el: Element): PinMark {
    const mark: PinMark = { id: this.nextPin++, spots: [], last: null, list: false };
    const now = listSpot(el, this.host);
    if (now) this.noteSpot(mark, now);
    return mark;
  }

  /** Keeps the spot that a selection's element has now (keepSpot). */
  private noteSpot(mark: PinMark, now: ListSpot) {
    mark.spots = keepSpot(mark.spots, now);
    mark.last = now;
    if (now.count > 1) mark.list = true;
  }

  /** True when a gone selection's item is the one of `el`: the same stamp and the same words of its own. */
  private ownItem(gone: Element, el: Element): boolean {
    const mark = this.pinMarks.get(gone);
    return (
      mark?.spots.some(
        (s) => s.stamp === el.getAttribute(SRC_ATTR) && listSpot(el, this.host, s.depth)?.words[1] === s.words[1],
      ) === true
    );
  }

  /**
   * Keeps each selection on its own item.
   * While its element shows its item, the spot for the list's length now
   * follows it at each placement (noteSpot), such as after a sort; the
   * spots for other lengths stay. An element of a list whose own words and
   * both neighbours' words all changed shows another item now (otherItem),
   * as in a list keyed by index: the selection leaves it and is gone. It
   * keeps a copy of the element with no children, which is never on the
   * page. A gone selection is found again by the spot for the list's
   * length now (foundAgain), only in the same list, and never on an
   * element that another selection has. Else it stays in the selection,
   * gone: its outline hides, its chip stays, and it comes back when its
   * list does. True when one changed.
   */
  private refindPins(): boolean {
    let changed = false;
    const taken = new Set(this.pins.filter((el) => el.isConnected));
    this.pins = this.pins.map((el) => {
      const mark = this.markOf(el);
      let pin = el;
      if (el.isConnected) {
        const now = listSpot(el, this.host, depthOf(mark));
        if (!now) return el;
        if (!(mark.list && mark.last && otherItem(mark.last, now))) {
          this.noteSpot(mark, now);
          return el;
        }
        taken.delete(el);
        this.pinMarks.delete(el);
        pin = el.cloneNode(false) as Element;
        this.pinMarks.set(pin, mark);
        changed = true;
      }
      const next = foundAgain(mark.spots, this.host, taken);
      if (!next) return pin;
      taken.add(next);
      this.pinMarks.set(next, mark);
      const now = listSpot(next, this.host, depthOf(mark));
      if (now) this.noteSpot(mark, now);
      changed = true;
      return next;
    });
    return changed;
  }

  /**
   * The selected element that the quick chat sits beside: the first one
   * that is on the page and laid out. A selection whose element is
   * gone does not hold the quick chat away from the others.
   */
  private quickEl(): Element | undefined {
    const on = this.pins.filter((el) => el.isConnected);
    if (!hasLayout()) return on[0];
    return on.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 || r.height > 0;
    });
  }

  /**
   * Puts the quick chat's card beside the first selected element that is
   * on the page (quick.ts, quickEl). It hides while no selected element is
   * there, or while that element is off screen, and comes back with it,
   * with its text and its focus.
   */
  placeQuick() {
    const card = this.quickBox.firstElementChild as HTMLElement | null;
    // A placement can come after destroy(): the overlay is off the page then.
    if (!card || !this.host.isConnected) return;
    const el = this.quickEl();
    const r = el?.isConnected ? el.getBoundingClientRect() : null;
    const v = viewport();
    card.style.width = `${quickWidth(v)}px`;
    const away = !r || (hasLayout() && (!(r.width || r.height) || !onScreen(r, v)));
    if (away) {
      // Typing must not go on into a card that does not show: the focus leaves, and comes back with the card.
      if (this.shadow.activeElement === this.textarea) {
        this.quickRefocus = true;
        this.textarea.blur();
      }
      card.style.visibility = "hidden";
      return;
    }
    card.style.visibility = "";
    if (this.quickRefocus) {
      this.quickRefocus = false;
      const a = document.activeElement;
      if (!a || a === document.body || a === this.host) this.textarea.focus({ preventScroll: true });
    }
    // The frame: the selected element's outline, 4 px around its box (layer.ts).
    const pad = 4;
    const tab = card.querySelector<HTMLElement>("[data-tab]");
    const frame = { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
    const size = {
      w: card.offsetWidth || quickWidth(v),
      h: card.offsetHeight || 80,
      tab: tab ? { w: tab.offsetWidth, h: tab.offsetHeight } : undefined,
    };
    // The labels go first; the quick chat keeps off them as placed now.
    const room = this.layer.quickRoom();
    // It keeps the side it opened on beside this element while that side fits (B3-3).
    const kept = this.quickSide && this.quickSide.el === el ? this.quickSide.side : undefined;
    const spot = quickSpot(frame, size, v, room(0), kept);
    if (!kept && el) this.quickSide = { el, side: spot.side };
    // Held at the viewport's edge, it is fixed, so a scroll does not move it (space.ts).
    // The labels move with the page too, unless they are fixed.
    card.style.position = held(spot.top, (dy) => quickSpot(lower(frame, dy), size, v, room(dy), kept).top)
      ? "fixed"
      : "";
    card.style.left = `${spot.left}px`;
    card.style.top = `${spot.top}px`;
    card.style.setProperty("--tab-x", `${spot.tabX}px`);
    card.dataset.side = spot.side;
  }

  /**
   * Fits the textarea to its text: one line at first, up to TEXT_MAX, then
   * it scrolls. It keeps the text's scroll. The composer grows into the
   * thread's view: a thread at its bottom stays at its bottom, and the end
   * of the newest reply stays in view.
   */
  private fitText() {
    const ta = this.textarea;
    if (!ta.isConnected) return;
    const body = this.open && this.tab === "thread" ? ta.closest(".panel")?.querySelector<HTMLElement>(".body") : null;
    const end = body ? atEnd(body) : false;
    const was = body?.scrollTop ?? 0;
    const top = ta.scrollTop;
    ta.style.height = "auto";
    const need = ta.scrollHeight;
    ta.style.height = need > 0 ? `${Math.min(need, TEXT_MAX)}px` : "";
    if (ta.scrollTop !== top) ta.scrollTop = top;
    // The "auto" height above can move the thread for a moment: put it back.
    if (body && end) body.scrollTop = body.scrollHeight;
    else if (body && body.scrollTop !== was) body.scrollTop = was;
  }

  /** Puts the one textarea in the composer's slot (views.ts), when the panel or the quick chat is new. */
  private slotText(root: Element | null) {
    // The composer's slot, not the slot of a take's options in the thread (takemsg.ts).
    const slot = root?.querySelector(".field[data-slot]");
    if (slot && this.textarea.parentNode !== slot) slot.append(this.textarea);
  }

  /** The focused element, inside shadow roots. Docked, it is in the studio while this page has no focus. */
  private activeInside(): Element | null {
    const top = this.deck && this.studio && !document.hasFocus() ? this.studio.win.document : document;
    let a: Element | null = top.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  private onKey(e: KeyboardEvent) {
    // The full view of a picture takes its keys first, then an open question.
    if (this.lightbox.key(e) || this.question.key(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!e.altKey && !e.metaKey && !e.ctrlKey && this.menu.key(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!e.altKey && !e.metaKey && !e.ctrlKey && this.isOurs(e) && this.takeBarKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === "Alt") {
      if (!e.repeat) {
        this.altAlone = true;
        this.altDownAt = performance.now();
        // While Onsite is hidden, Alt shows neither the hover nor the Changes view.
        if (this.hideAll) return;
        clearTimeout(this.altTimer);
        // After a moment, so a shortcut such as Alt+L does not flash the view.
        // In the composer the wait is longer, so ⌥↵ (pin as comment) does not flash it.
        const wait = this.activeInside() === this.textarea ? ALT_WAIT_TYPING : ALT_WAIT;
        this.altTimer = window.setTimeout(() => this.altDown(), wait);
        // In a text field, Alt is part of typing, as in Alt+↑ or Alt+E: no hover flashes.
        if (!this.typing()) this.hoverUnder();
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
    if (this.hideKey(e) || (!this.hideAll && this.originalKey(e))) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // While Onsite is hidden, every other key is the page's.
    if (this.hideAll) return;
    if (!this.isOurs(e) || e.altKey) {
      if (this.climb(e)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }
    if (e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && e.key.startsWith("Arrow") && this.onHandle()) {
      e.preventDefault();
      if (this.drag) return;
      this.setTip(false);
      this.snapTo(neighbour(this.anchor, e.key), "person");
      return;
    }
    if (e.key === "Escape" && this.drag) {
      this.endDrag(true);
      return;
    }
    if (e.key === "Escape" && this.tip) {
      this.setTip(false);
      return;
    }
    if (e.key === "Escape") {
      if (this.openComment) this.openComment = "";
      else if (this.altMenu) this.altMenu = "";
      else if (this.mode !== "idle") this.setMode("idle");
      else if (this.quick) {
        this.quick = false;
        this.pins = [];
        this.hover = null;
      } else if (this.open && this.tab !== "thread" && this.isOurs(e)) {
        // Changes and Export open over the thread: Escape goes back to it.
        this.setTab("thread");
        this.textarea.focus();
        return;
      } else if (this.open && this.isOurs(e) && !this.deck) {
        // The focus goes to the dock, not to the page, so Enter opens the panel again. A docked panel stays open.
        this.setOpen(false);
        this.focusDock();
        return;
      } else return;
      this.render();
      return;
    }
  }

  /**
   * Alt went down: the hover box shows at once on the stamped element under
   * the pointer, as a move of the pointer would show it. Over the
   * overlay's own parts, nothing is hovered. While a text field has the
   * focus, Alt does not call this: the hover waits for a move.
   */
  private hoverUnder() {
    const p = this.pointer;
    if (!p || p.ours || this.hover || typeof document.elementFromPoint !== "function") return;
    // A scroll from now on picks with the pointer too, as after a move with Alt (onScroll).
    p.alt = true;
    const hit = document.elementFromPoint(p.x, p.y);
    if (!hit || hit === this.host) return;
    this.hoverOn(stamped(hit));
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
    // While Onsite is hidden, a double tap does not open the panel: ⌥H or the dock shows Onsite first.
    if (!tap || this.hideAll) {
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

  /**
   * The window lost the focus: Alt counts as up. Docked, the focus that
   * moves between the frame and the studio stays in the studio's tab:
   * that is no loss.
   */
  private onBlur() {
    const top = this.studio?.win;
    if (!this.deck || !top) return this.altUp();
    setTimeout(() => {
      if (!top.document.hasFocus()) this.altUp();
    }, 0);
  }

  private altDown() {
    this.altTimer = 0;
    if (this.alt !== "off" || this.hideAll) return;
    this.alt = "held";
    this.altMenu = "";
    void this.loadMarks();
    this.render();
  }

  private altUp() {
    clearTimeout(this.altTimer);
    this.altTimer = 0;
    if (this.hover && this.mode === "idle") this.hover = null;
    // A scroll after this does not pick with the pointer.
    if (this.pointer) this.pointer.alt = false;
    if (this.alt === "held") {
      this.alt = "off";
      this.altMarks = null;
      this.altMenu = "";
    }
    this.render();
  }

  /** Hides the Alt view that a hold of Alt showed, as a release of Alt does. */
  private dropAltView() {
    clearTimeout(this.altTimer);
    this.altTimer = 0;
    if (this.alt !== "held") return;
    this.alt = "off";
    this.altMarks = null;
    this.altMenu = "";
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

  // ─── Asks: their frames, take bars and news ─────────────────────────

  /** The asks that show a frame now. The page layer draws none while the Alt view is on. */
  frames(): FrameAsk[] {
    return frameAsks(this.thread, this.linePick, Date.now(), this.stepWords);
  }

  /** The words of a working run's one step line, held steady; "" when the run does not work. */
  stepNow(run: RunId): string {
    return this.stepWords.get(run) ?? "";
  }

  /**
   * Takes the step words of the working runs from the state now, held
   * steady (steady.ts), and sets a timer to draw again when a held phrase
   * may give way. The newest words win when it fires.
   */
  private holdSteps() {
    const now = Date.now();
    const runs: StepNow[] = [];
    for (const f of frameAsks(this.thread, this.linePick, now)) {
      if (!f.running) continue;
      const many = f.tabs.length > 1;
      const steps = this.thread.entries.find((e) => e.id === f.running && e.who === "person")?.steps;
      const live = this.thread.live?.find((l) => l.run === f.running);
      runs.push({
        run: f.running,
        live: liveStepText(live, many, now),
        // "Waiting for Claude" and its time do not stay once data comes.
        lasts: !isQuiet(live, now),
        logged: stepTag(steps, many, undefined, now),
      });
    }
    this.stepWords = this.steady.update(runs, now);
    clearTimeout(this.holdTimer);
    this.holdTimer = 0;
    const due = this.steady.due();
    if (due)
      this.holdTimer = window.setTimeout(
        () => {
          this.holdTimer = 0;
          this.render();
        },
        Math.max(0, due - now),
      );
  }

  /** The ask of a run, by the state's asks. */
  askOf(run: RunId): RunId {
    return askOf(this.thread, run);
  }

  /** An ask's title, by the id of any of its runs; "" when the state has no such ask. */
  titleOf(run: RunId): string {
    const ask = this.askOf(run);
    return this.thread.asks?.find((a) => a.id === ask)?.title ?? "";
  }

  /** The selected ask, while the state has it. */
  selectedAsk() {
    return this.askId ? this.thread.asks?.find((a) => a.id === this.askId) : undefined;
  }

  /**
   * What the take bar of an ask shows now (takebar.ts), and the run's time
   * for the chat's header; undefined while the ask shows no frame.
   */
  takeBar(ask: RunId): TakeBarView | undefined {
    const f = this.frames().find((x) => x.ask === ask);
    if (!f) return undefined;
    return takeBarView(f, {
      ...(this.picked.has(f.ask) ? { picked: this.picked.get(f.ask)! } : {}),
      running: this.thread.running,
      made: (t) =>
        t.version > 1 ? (this.thread.entries.find((e) => e.id === t.of && e.who === "person")?.text ?? "") : "",
      cover: (t) => coverNote(t, this.thread.takes, (run) => this.titleOf(run)),
      busy: Boolean(this.busy),
      list: this.versionList,
    });
  }

  /**
   * A key press in the take bar or its list of versions (takebar.ts,
   * barKey). Escape closes the list of versions. In a text field, the
   * key is the field's. Returns true when it used the key.
   */
  private takeBarKey(e: KeyboardEvent): boolean {
    const path = e.composedPath();
    const bar = this.uiRoot.querySelector<HTMLElement>("[data-takebar]");
    const list = this.uiRoot.querySelector<HTMLElement>(".panel > .tvlist");
    if (!bar || !(path.includes(bar) || (list !== null && path.includes(list)))) return false;
    if (e.key === "Escape") {
      if (!list) return false;
      this.takeActs.toggleVersions(false);
      bar.querySelector<HTMLElement>("[data-version]")?.focus({ preventScroll: true });
      return true;
    }
    // By node type, not `instanceof`: docked, the target comes from the studio's document.
    const target = path[0] as Node | undefined;
    if (target?.nodeType === Node.ELEMENT_NODE && isTyping(target as Element)) return false;
    const v = this.takeBar(bar.getAttribute("data-takebar") ?? "");
    if (!v) return false;
    if (this.busy && e.key !== "Enter") return true;
    return barKey(v, this.takeActs, e);
  }

  /** The runs of an ask that have ended, and its ready takes: what news counts. */
  private progress(ask: RunId): { done: number; ready: string[] } {
    const a = this.thread.asks?.find((x) => x.id === ask);
    if (!a) return { done: 0, ready: [] };
    const done = a.runs.filter((r) =>
      this.thread.entries.some((e) => e.id === r && (e.who === "agent" || e.who === "error")),
    ).length;
    const ready = this.thread.takes
      .filter((t) => a.runs.includes(t.of) && t.state === "open" && isReady(t, this.thread.running))
      .map((t) => t.id);
    return { done, ready };
  }

  /** Notes that the person has seen the ask as it is now: its label's dot goes. */
  markSeen(ask: RunId) {
    const a = this.thread.asks?.find((x) => x.id === ask);
    if (!a) return;
    const was = this.seen.get(ask);
    if (was && was.seq === a.seq) return;
    this.seen.set(ask, { seq: a.seq, ...this.progress(ask) });
    store.set("seen", JSON.stringify(Object.fromEntries(this.seen)));
  }

  /**
   * True when the ask has news that the person has not seen since they
   * last opened it: a run of it ended, or a take of it became ready.
   */
  hasNews(ask: RunId): boolean {
    const a = this.thread.asks?.find((x) => x.id === ask);
    const was = this.seen.get(ask);
    if (!a || (was && a.seq <= was.seq)) return false;
    const now = this.progress(ask);
    if (!was) return now.done > 0 || now.ready.length > 0;
    return now.done > was.done || now.ready.some((id) => !was.ready.includes(id));
  }

  /** The asks with news (hasNews). */
  news(): Set<RunId> {
    return new Set((this.thread.asks ?? []).map((a) => a.id).filter((id) => this.hasNews(id)));
  }

  /** The person looks at the selected ask now, in its chat: what it shows is seen. */
  private lookedAt() {
    const a = this.selectedAsk();
    if (a && this.open && this.tab === "thread") this.markSeen(a.id);
  }

  /** Selects an ask, or none. The panel shows its chat, or the list of asks for none. */
  setAsk(ask: RunId | "") {
    if (ask !== this.askId) this.versionList = false;
    this.askId = ask;
    store.set("ask", ask || null);
  }

  /**
   * A click on an ask's label or frame: selects the ask and opens the
   * panel on its chat, where the take bar and the take messages are. The
   * page does not scroll: the person points at the frame already.
   */
  selectAsk(ask: RunId) {
    this.setAsk(ask);
    this.markSeen(ask);
    this.tab = "thread";
    store.set("tab", "thread");
    if (this.open) {
      this.render();
      queueMicrotask(() => this.textarea.focus({ preventScroll: true }));
    } else this.setOpen(true);
  }

  /** The page of each ask that this browser started, by its id: a row of the list opens the ask there. */
  private routes(): Record<string, string> {
    try {
      return JSON.parse(local.get("routes") ?? "{}") as Record<string, string>;
    } catch {
      return {};
    }
  }

  /** Remembers the page that an ask was made on. */
  private keepRoute(ask: RunId) {
    const all = this.routes();
    all[ask] = here();
    // The newest 200 asks are enough.
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete all[k];
    local.set("routes", JSON.stringify(all));
  }

  /**
   * A row of the list of asks: goes to the ask. An ask made on another
   * page of the app opens that page first, and the ask opens after the
   * load. Then its element scrolls into view, its frame is selected and
   * its chat opens.
   */
  openAsk(ask: RunId) {
    const route = this.routes()[ask];
    if (route && route !== here()) {
      store.set("openask", ask);
      location.assign(route);
      return;
    }
    this.goToAsk(ask);
  }

  /** Selects an ask, opens its chat, and scrolls its element into view. */
  goToAsk(ask: RunId) {
    this.setAsk(ask);
    this.markSeen(ask);
    this.tab = "thread";
    store.set("tab", "thread");
    this.setOpen(true);
    const f = this.frames().find((x) => x.ask === ask);
    const el = this.layer.frameEls(ask)[0] ?? findMarked({ stamps: f?.selected ?? [] }, this.host)[0];
    el?.scrollIntoView?.({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  }

  /** Back from an ask's chat to the list of asks. */
  showList() {
    this.setAsk("");
    this.render();
  }

  /** Reads what the open takes change again, for the frames, once the calls in a short while settle. */
  loadFrameMarksSoon(ms = 120) {
    clearTimeout(this.frameTimer);
    this.frameTimer = window.setTimeout(async () => {
      if (this.frames().length === 0) {
        this.frameMarks = null;
        return;
      }
      try {
        const marks = await this.client.call("GET marks", {});
        // React renders a moment after an update: find the elements then.
        await frame();
        this.frameMarks = marks;
        this.layer.draw();
      } catch {
        // The server did not answer: the frames keep what they had.
      }
    }, ms);
  }

  // ─── The menu's settings ─────────────────────────────────────────────

  /**
   * Saves part of the prefs. The server merges it into the saved prefs:
   * a field left out keeps its value, and null gives a field its default.
   */
  async savePrefs(p: Partial<{ [K in keyof Prefs]: Prefs[K] | null }>) {
    // The route's type is the whole Prefs; the server takes a part of it.
    const out = await this.client.call("POST prefs", p as Prefs);
    this.pref = out.scheme;
    this.hidden = out.hidden === true;
    this.model = out.model || undefined;
    this.takes = clampTakes(out.takes);
    this.runsAtOnce = clampRuns(out.runsAtOnce);
    this.showChanges = out.showChanges === "end" ? "end" : "live";
    this.designBase = out.designBase || undefined;
    this.keepMotion(out);
    return out;
  }

  /**
   * Takes the working animation, the Motion setting and the frame settings
   * from the prefs, and keeps them in the tab for the first render.
   */
  private keepMotion(p: Prefs) {
    this.working = workingFrom(p.working);
    this.motion = motionFrom(p.motion);
    setMotion(this.motion);
    store.set("working", this.working === "hops" ? null : this.working);
    store.set("motion", this.motion === "system" ? null : this.motion);
    this.framePrefs = {
      motion: frameMotionFrom(p.frameMotion),
      outline: frameOutlineFrom(p.frameOutline),
      labels: frameLabelsFrom(p.frameLabels),
    };
    store.set("frame-motion", this.framePrefs.motion === "icon" ? null : this.framePrefs.motion);
    store.set("frame-outline", this.framePrefs.outline === "corners" ? null : this.framePrefs.outline);
    store.set("frame-labels", this.framePrefs.labels === "hover" ? null : this.framePrefs.labels);
  }

  /** Sets one or more of the frame settings: Frame animation, Frame outline and Frame labels. */
  async setFramePrefs(next: Partial<FramePrefs>) {
    const before = this.framePrefs;
    this.framePrefs = { ...before, ...next };
    this.render();
    try {
      await this.savePrefs({
        ...(next.motion ? { frameMotion: next.motion } : {}),
        ...(next.outline ? { frameOutline: next.outline } : {}),
        ...(next.labels ? { frameLabels: next.labels } : {}),
      });
    } catch (e) {
      this.framePrefs = before;
      this.showToast(`Could not keep the frame setting: ${(e as Error).message}`);
    }
    this.render();
  }

  /** Sets how the logo moves while a run works: Corner hops, Relay or Pulse. */
  async setWorking(next: WorkingLogo) {
    const before = this.working;
    this.working = next;
    this.render();
    try {
      await this.savePrefs({ working: next });
    } catch (e) {
      this.working = before;
      this.showToast(`Could not keep the working animation: ${(e as Error).message}`);
    }
    this.render();
  }

  /** Sets the overlay's motion: System, Full or Reduced. It applies at once, everywhere in the overlay. */
  async setMotionPref(next: MotionPref) {
    const before = this.motion;
    this.motion = next;
    setMotion(next);
    this.render();
    try {
      await this.savePrefs({ motion: next });
    } catch (e) {
      this.motion = before;
      setMotion(before);
      this.showToast(`Could not keep the motion: ${(e as Error).message}`);
    }
    this.render();
  }

  /** Hides or shows the dock. The first hide says how to open Onsite again. */
  async setHidden(hidden: boolean) {
    const before = this.hidden;
    this.hidden = hidden;
    this.setTip(false);
    this.render();
    try {
      await this.savePrefs({ hidden: hidden || null });
      if (hidden && !local.get("hid-once")) {
        local.set("hid-once", "1");
        this.showToast(`The Onsite icon is hidden. Double-tap ${altKey()} to open Onsite, then choose Show icon.`);
      }
    } catch (e) {
      this.hidden = before;
      this.showToast(`Could not ${hidden ? "hide" : "show"} the icon: ${(e as Error).message}`);
    }
    this.render();
  }

  /** Sets the panel's scheme: auto, light or dark. */
  async setScheme(next: SchemePref) {
    this.pref = next;
    this.render();
    try {
      await this.savePrefs({ scheme: next });
      this.render();
    } catch (e) {
      this.showToast(`Could not keep the scheme: ${(e as Error).message}`);
    }
  }

  /** Moves the dock to an anchor, as a drag does, and keeps it in prefs. */
  moveDock(a: DockAnchor) {
    this.snapTo(a, "person");
  }

  /** Puts the focus on the dock, or on the panel's menu button while the panel is open or the dock is hidden. */
  focusDock() {
    const sel = this.open ? ".panel [data-menu-button]" : "[data-dock], [data-menu-button]";
    this.mover.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
  }

  // ─── Panel actions ───────────────────────────────────────────────────

  setOpen(open: boolean) {
    // The docked panel is always open.
    if (this.deck && !open) return;
    this.open = open;
    if (!this.deck) store.set("open", open ? "1" : null);
    if (open) this.setTip(false);
    // The menu opens over the open panel: it closes when the panel opens or closes.
    this.menu.close();
    // The panel takes over the quick chat's draft and selection.
    if (open) this.quick = false;
    if (!open) {
      this.mode = "idle";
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

  // ─── The dock's place: drag, keys and snap ───────────────────────

  /** The dock was clicked: open or close the panel, unless a drag of the dock just ended. */
  dockClick() {
    if (this.noClick) {
      this.noClick = false;
      return;
    }
    // While Onsite is hidden, the dock only shows it again.
    if (this.hideAll) return this.toggleHideAll();
    // With the menu open, a click on the dock only closes the menu.
    if (this.menu.open) return this.menu.close();
    this.setOpen(!this.open);
  }

  /**
   * Hides every part of Onsite, or shows them again: ⌥H, the eye in the
   * panel's header, the menu, or a click on the faded dock. While hidden,
   * the shadow root's CSS hides all but the dock (styles.ts), the page
   * layer, the quick chat, the panel and the tooltips. Their state stays,
   * so they come back as they were. Alt does not pick or show the Changes
   * view, a toast that comes is dropped, and a flash plays unseen. In the
   * side-by-side page, the docked panel stays: it sits beside the page, not
   * over it, and its eye shows Onsite again.
   */
  toggleHideAll() {
    this.hideAll = !this.hideAll;
    store.set("hide-all", this.hideAll ? "1" : null);
    let refocus = false;
    if (this.hideAll) {
      this.menu.close();
      this.setTip(false);
      this.iconTip.hide();
      this.hover = null;
      if (this.mode !== "idle") this.mode = "idle";
      clearTimeout(this.altTimer);
      this.altTimer = 0;
      this.alt = "off";
      this.altMarks = null;
      this.altMenu = "";
      this.openComment = "";
      this.lightbox.close();
      this.endToast();
      // The focus leaves the parts that hide: it goes to the dock, so a key press can show Onsite again.
      const a = this.activeInside();
      if (a && this.shadow.contains(a) && !a.matches(".dock")) {
        (a as HTMLElement).blur();
        refocus = !this.deck;
      }
    }
    this.render();
    if (refocus) this.mover.querySelector<HTMLElement>("[data-dock]")?.focus({ preventScroll: true });
  }

  /** True when the dock or the panel's header has the focus. */
  private onHandle(): boolean {
    const a = this.activeInside();
    return Boolean(a && this.shadow.contains(a) && (a.matches(".dock") || a.closest(".head")));
  }

  /** A press on the dock or on the panel's header: a drag starts once the pointer moves DRAG_MIN pixels. */
  dragStart(e: PointerEvent, from: Drag["from"]) {
    // The docked panel does not move.
    if (e.button !== 0 || this.drag || this.deck) return;
    if (from === "head" && (e.target as Element | null)?.closest?.(NOT_A_HANDLE)) return;
    const el = e.currentTarget as HTMLElement;
    this.noClick = false;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // No capture (an old browser or a test DOM): the element still gets the moves over it.
    }
    this.drag = { pointer: e.pointerId, el, from, x: e.clientX, y: e.clientY, moved: false, target: this.anchor };
    el.addEventListener("pointermove", this.onDragMove);
    el.addEventListener("pointerup", this.onDragUp);
    el.addEventListener("pointercancel", this.onDragCancel);
    el.addEventListener("lostpointercapture", this.onDragCancel);
  }

  private readonly onDragMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_MIN) return;
    if (!d.moved) {
      d.moved = true;
      this.setTip(false);
      this.menu.close();
      this.mover.classList.add("dragging");
      // The toast's pill folds at once. After the snap, a toast that still shows grows again at the new place.
      this.dropPill();
    }
    e.preventDefault();
    // The dock and the panel follow the pointer directly, with no transition.
    this.mover.style.transform = `translate(${dx}px, ${dy}px)`;
    d.target = nearestAnchor(e.clientX, e.clientY, viewport());
    const b = dockBox(d.target, viewport());
    this.hint.style.left = `${b.left}px`;
    this.hint.style.top = `${b.top}px`;
    this.hint.hidden = false;
  };

  private readonly onDragUp = (e: PointerEvent) => {
    if (this.drag && e.pointerId === this.drag.pointer) this.endDrag(false);
  };

  private readonly onDragCancel = (e: PointerEvent) => {
    if (this.drag && e.pointerId === this.drag.pointer) this.endDrag(true);
  };

  /** Ends a drag: snap to the nearest anchor, or back to where it was when the drag is cancelled. */
  private endDrag(cancel: boolean) {
    const d = this.drag;
    if (!d) return;
    d.el.removeEventListener("pointermove", this.onDragMove);
    d.el.removeEventListener("pointerup", this.onDragUp);
    d.el.removeEventListener("pointercancel", this.onDragCancel);
    d.el.removeEventListener("lostpointercapture", this.onDragCancel);
    try {
      if (d.el.hasPointerCapture?.(d.pointer)) d.el.releasePointerCapture(d.pointer);
    } catch {
      // The capture is gone already.
    }
    this.hint.hidden = true;
    this.mover.classList.remove("dragging");
    if (!d.moved) {
      this.drag = null;
      if (this.stale) this.render();
      return;
    }
    // A drag of the dock ends in a click on the dock: that click must not open the panel.
    if (d.from === "dock") this.noClick = true;
    if (cancel) this.snapTo(this.anchor, "back");
    else this.snapTo(d.target, "person");
  }

  /**
   * Moves the dock and the panel to an anchor, with a transform from where
   * they are now (FLIP). "person" saves the anchor in prefs; "back" does
   * not. Under reduced motion they jump. Only the person moves the panel:
   * it never moves by itself to keep off what it covers.
   */
  private snapTo(next: DockAnchor, why: "person" | "back") {
    // The toast's pill does not glide with the dock: it goes at once, and grows again at the new anchor.
    if (next !== this.anchor) this.dropPill();
    const els = [...this.mover.querySelectorAll<HTMLElement>(".dock, .panel")];
    const before = els.map((el) => el.getBoundingClientRect());
    if (why === "person" && next !== this.saved) {
      this.saved = next;
      store.set("dock", next);
      void this.saveDock(next);
    } else if (why === "person") {
      // The person chose the anchor it shows now: it stays, and stays when the targets clear.
      this.saved = next;
    }
    this.anchor = next;
    this.drag = null;
    this.mover.style.transform = "";
    this.place();
    // A comment's card moves off the panel's new place now, in the same frame.
    this.layer.position();
    this.recheckScheme();
    const moved = els.flatMap((el, i) => {
      const a = before[i];
      const b = el.getBoundingClientRect();
      const dx = a ? a.left - b.left : 0;
      const dy = a ? a.top - b.top : 0;
      return dx === 0 && dy === 0 ? [] : [{ el, dx, dy }];
    });
    // The panel that just opened pops in at its place. The dock does not glide
    // across the page to it: it fades in there with the panel.
    const opening = this.mover.querySelector(".panel.opening") !== null;
    if (opening) for (const m of moved) if (m.el.matches(".dock")) m.el.classList.add("in");
    const moves = opening ? [] : moved;
    if (reducedMotion() || moves.length === 0) return this.snapDone();
    for (const m of moves) {
      m.el.style.transition = "none";
      m.el.style.transform = `translate(${m.dx}px, ${m.dy}px)`;
    }
    void this.mover.offsetWidth;
    for (const m of moves) {
      m.el.classList.add("snapping");
      m.el.style.transition = "";
      m.el.style.transform = "";
    }
    clearTimeout(this.snapTimer);
    this.snapTimer = window.setTimeout(() => this.snapDone(), MOTION.snap + 40);
  }

  private snapDone() {
    clearTimeout(this.snapTimer);
    this.snapTimer = 0;
    for (const el of this.mover.querySelectorAll(".snapping")) el.classList.remove("snapping");
    if (this.stale) this.render();
  }

  private async saveDock(dock: DockAnchor) {
    try {
      await this.client.call("POST prefs", { scheme: this.pref, dock });
    } catch (e) {
      this.showToast(`Could not keep the place of Onsite: ${(e as Error).message}`);
    }
  }

  /**
   * The open panel's box: where it ends up, not where a snap or its opening
   * animation shows it now. A comment's card keeps clear of this box.
   */
  private panelBox(): Box | null {
    const panel = this.ui.querySelector<HTMLElement>(".panel");
    // The docked panel is not over the page.
    if (!panel || this.deck) return null;
    return besideRect(this.anchor, viewport(), PANEL_W, panel.offsetHeight);
  }

  /** Puts the dock, the panel and the tooltip at the anchor. */
  place() {
    if (this.deck) return this.placeDocked();
    const v = viewport();
    const a = this.anchor;
    this.mover.dataset.row = rowOf(a);
    this.extras.dataset.toast = a === "bottom-center" ? "top" : "bottom";
    const dock = this.mover.querySelector<HTMLElement>(".dock");
    if (dock) {
      const b = dockBox(a, v);
      dock.style.left = `${b.left}px`;
      dock.style.top = `${b.top}px`;
    }
    // The menu button sits on the dock's top-left corner; the badge has the top-right one.
    const more = this.mover.querySelector<HTMLElement>("[data-dockmore]");
    if (more) {
      const b = dockBox(a, v);
      more.style.left = `${b.left - 6}px`;
      more.style.top = `${b.top - 6}px`;
    }
    const beside = (el: HTMLElement | null, want: number, gap?: number) => {
      if (!el) return;
      const b = besideBox(a, v, want, gap);
      el.style.left = `${b.left}px`;
      el.style.width = `${b.width}px`;
      el.style.top = b.top === undefined ? "" : `${b.top}px`;
      el.style.bottom = b.bottom === undefined ? "" : `${b.bottom}px`;
      el.style.maxHeight = `${b.maxHeight}px`;
    };
    const panel = this.mover.querySelector<HTMLElement>(".panel");
    beside(panel, PANEL_W);
    // One height for every view: the header stays in place while the thread grows or the view changes.
    if (panel) panel.style.height = `${panelHeight(a, v)}px`;
    // The toast's pill lays out after the page layer, in placePill.
    beside(this.tipEl, TIP_W, TIP_GAP);
    if (this.menu.open) {
      // With the panel open, the menu opens over it, under its ⋯ button, and the panel stays open.
      const over = panel ? this.menuSpot(panel) : null;
      const m = this.menu.el;
      m.toggleAttribute("data-over", over !== null);
      if (!over) beside(m, MENU_W, TIP_GAP);
      else {
        m.style.left = `${over.left}px`;
        m.style.width = `${over.width}px`;
        m.style.top = `${over.top}px`;
        m.style.bottom = "";
        m.style.maxHeight = `${over.height}px`;
      }
    }
    this.question.place();
  }

  /**
   * Docked: the panel fills the studio's chat column by its styles
   * (deck.ts). The menu opens over the panel, under the header's ⋯ button,
   * placed by their boxes in the studio's window.
   */
  private placeDocked() {
    // The toast sits at the bottom of the column, over the composer (deck.ts).
    this.extras.dataset.toast = "bottom";
    const panel = this.mover.querySelector<HTMLElement>(".panel");
    const more = panel?.querySelector<HTMLElement>(".head [data-menu-button]");
    if (this.menu.open && panel && more) {
      const box = (r: DOMRect): Box => ({ left: r.left, top: r.top, width: r.width, height: r.height });
      const over = overPanel(box(panel.getBoundingClientRect()), box(more.getBoundingClientRect()), MENU_W);
      const m = this.menu.el;
      m.toggleAttribute("data-over", true);
      m.style.left = `${over.left}px`;
      m.style.width = `${over.width}px`;
      m.style.top = `${over.top}px`;
      m.style.bottom = "";
      m.style.maxHeight = `${over.height}px`;
    }
    this.question.place();
  }

  /**
   * Lays the toast's pill out at the dock. It grows along the dock's row and
   * stops at the open panel's edge. Where it can, it keeps off the
   * quick chat and the selected elements. It reads their boxes as they
   * show now, so it lays out after the page layer has drawn or moved.
   */
  private placePill() {
    if (!this.pill.shows) return;
    const parts: Box[] = [];
    // The quick chat as it shows now: this runs after the layer placed it.
    const quick = this.quickBox.firstElementChild as HTMLElement | null;
    if (quick && quick.style.visibility !== "hidden") {
      const r = quick.getBoundingClientRect();
      if (r.width > 0) parts.push({ left: r.left, top: r.top, width: r.width, height: r.height });
    }
    // A selection's outline lies 4 px out from its element, and its number 11 px further out at the top-left corner (layer.ts).
    for (const el of this.pins) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 || r.height > 0)
        parts.push({ left: r.left - 15, top: r.top - 15, width: r.width + 19, height: r.height + 19 });
    }
    const panel = this.mover.querySelector(".panel") ? this.panelBox() : null;
    this.pill.place(this.anchor, viewport(), panel, parts);
  }

  /**
   * The menu's box over the open panel, under the ⋯ button in its header.
   * The panel's box comes from the anchor and the button's from its
   * offsets, not from rects: a snap or the entrance moves the panel with
   * a transform for a moment.
   */
  private menuSpot(panel: HTMLElement): Box | null {
    const more = panel.querySelector<HTMLElement>(".head [data-menu-button]");
    if (!more) return null;
    const v = viewport();
    const height = panelHeight(this.anchor, v);
    const p = besideBox(this.anchor, v, PANEL_W);
    const box = { left: p.left, top: p.top ?? v.h - (p.bottom ?? 0) - height, width: p.width, height };
    // Offsets count from the panel's padding edge, inside its border.
    const button = {
      left: box.left + panel.clientLeft + more.offsetLeft,
      top: box.top + panel.clientTop + more.offsetTop,
      width: more.offsetWidth,
      height: more.offsetHeight,
    };
    return overPanel(box, button, MENU_W);
  }

  // ─── The dock's tooltip ──────────────────────────────────────────────

  /** The pointer rests on the dock: show the tooltip after a moment. */
  tipSoon(e: PointerEvent) {
    if (e.pointerType && e.pointerType !== "mouse") return;
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => this.setTip(true), TIP_DELAY);
  }

  /**
   * The dock got the focus: show the tooltip at once. A press of the dock
   * focuses it too, but then a drag has begun, and the click opens the panel.
   */
  tipFocus() {
    if (this.refocusing || this.drag) return;
    this.setTip(true);
  }

  /** Shows or hides the dock's tooltip. It never shows while the panel is open, during a drag, or over the toast's pill. */
  setTip(on: boolean) {
    clearTimeout(this.tipTimer);
    const show = on && !this.open && !this.menu.open && !this.hidden && !this.drag?.moved && !this.pill.shows;
    if (this.tip === show) return;
    this.tip = show;
    this.tipEl.hidden = !show;
  }

  setTab(tab: Tab) {
    this.tab = tab;
    store.set("tab", tab);
    if (tab === "export") {
      this.copied = false;
      this.loadExportSoon(0);
    }
    if (tab === "changes") this.loadChangesSoon(0);
    this.render();
  }

  setMode(mode: Mode) {
    this.mode = mode;
    if (mode === "idle") this.hover = null;
    this.render();
    if (mode !== "idle") this.textarea.focus();
  }

  setCount(n: number) {
    this.count = Math.max(1, Math.min(MAX_TAKES, n));
    this.render();
  }

  /** Shows or folds the steps of an ask. The thread stays where it is, also when it was at the bottom. */
  toggleSteps(run: RunId) {
    if (this.openSteps.has(run)) this.openSteps.delete(run);
    else this.openSteps.add(run);
    this.holdScroll = true;
    this.render();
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

  /** True when a run works now. */
  anyRunning(): boolean {
    return this.thread.running.length > 0;
  }

  /**
   * True when a new ask waits in the queue, by the core's rule: Prefs.runsAtOnce
   * runs work already, or an ask that waits could start first. An ask
   * that waits for a run of its own ask cannot.
   */
  wouldQueue(): boolean {
    const s = this.thread;
    if (s.running.length >= this.runsAtOnce) return true;
    const askOf = (run: RunId) => s.asks?.find((a) => a.runs.includes(run));
    return (s.queue ?? []).some((w) => !askOf(w)?.runs.some((r) => s.running.includes(r)));
  }

  /** True when MAX_QUEUE asks wait already: a new ask must wait for one to start. */
  queueFull(): boolean {
    return this.wouldQueue() && (this.thread.queue?.length ?? 0) >= MAX_QUEUE;
  }

  /**
   * The take that the next ask builds on, and the number of asks whose
   * shown takes serve the selected elements (base.ts, pickBase): the shown
   * take that serves their files, else the take shown last. An ask
   * that waits in the queue builds only on a take of a finished run.
   */
  basePick(): Base | undefined {
    return pickBase(
      this.thread,
      this.pins.map((el) => el.getAttribute(SRC_ATTR) ?? ""),
    );
  }

  /** The take that the next ask builds on (basePick), or undefined to start from the disk. */
  baseTake(): TakeView | undefined {
    return this.basePick()?.take;
  }

  /**
   * True when the composer can send: words, a chosen comment, or an
   * option that the person moved on the take that the message refines.
   * While a run works, the ask waits in the queue.
   */
  canSend(): boolean {
    if (this.busy || this.queueFull()) return false;
    if (this.draft.trim() !== "" || this.chosen.length > 0) return true;
    const t = this.quick ? undefined : this.refines(this.target());
    return t !== undefined && this.movedOptions(t).length > 0;
  }

  async send() {
    if (!this.canSend()) return;
    const target = this.target();
    const refines = this.quick ? undefined : this.refines(target);
    const moved = refines ? this.movedOptions(refines) : [];
    // A refine with moved options names them, so the agent knows the values that the person chose.
    const message = refines && moved.length ? refineText(refines.no, moved, this.draft) : this.draft.trim();
    // The person dropped the refine chip: the ask shows the original first, so the server makes new takes.
    const dropped = this.shownReady(target);
    if (!this.quick && dropped && dropped.id === this.refineDropped) {
      await this.show("", target);
      if (this.shownReady(target)) return;
    }
    if (await this.ask(message || "Work on the comments I chose.", this.count, [...this.chosen])) {
      this.draft = "";
      this.textarea.value = "";
      this.chosen = [];
      this.render();
    }
  }

  /**
   * With the panel open, the thread glides to the new ask when it shows,
   * also when the person reads further up. That holds for an ask
   * from Send, from a preset and from a refine.
   */
  private glideToNextAsk(sent: boolean) {
    this.sentAfter = sent && this.open ? this.lastAsk() : null;
  }

  /**
   * The ask that the composer sends to now: the quick chat's ask when the
   * person chose to refine one there, else the ask whose chat the panel
   * shows, while that ask goes on. "" starts a new ask.
   *
   * An ask goes on while it has a take that is not kept or skipped, or a
   * run that works or waits. A message in the chat of a finished ask, or of
   * an ask that made no take, is something new: it starts a new ask.
   */
  target(): RunId | "" {
    if (this.quick) return this.quickAsk;
    const a = this.open ? this.selectedAsk() : undefined;
    if (!a || a.state === "done") return "";
    if (a.state === "working" || a.state === "waiting") return a.id;
    return (this.frames().find((f) => f.ask === a.id)?.takes.length ?? 0) > 0 ? a.id : "";
  }

  /**
   * The take that a message to an ask refines: the take that the ask
   * shows, once it is ready, unless the person dropped its refine chip.
   */
  refines(ask: RunId | ""): TakeView | undefined {
    const t = this.shownReady(ask);
    return t && t.id !== this.refineDropped ? t : undefined;
  }

  /** The take that an ask shows, once it is ready. */
  private shownReady(ask: RunId | ""): TakeView | undefined {
    if (!ask) return undefined;
    const f = this.frames().find((x) => x.ask === ask);
    const t = f?.takes.find((x) => x.id === f.shown);
    return t && isReady(t, this.thread.running) ? t : undefined;
  }

  /**
   * The × on the composer's refine chip: the next message to the ask asks
   * for new takes, not the next version of the take that it shows. The
   * chip comes back when another take shows.
   */
  dropRefine() {
    this.refineDropped = this.refines(this.target())?.id ?? "";
    this.render();
    queueMicrotask(() => this.textarea.focus({ preventScroll: true }));
  }

  /**
   * Starts a run on the selection: from the composer, or from a preset in
   * the menu. With a target ask (target), the run continues that ask:
   * it refines the take that the ask shows, or makes new takes while the
   * ask shows the original. Else it starts a new ask, with a title from the
   * first selected element. The selection and the composer's count go
   * back to their defaults. Returns false when the server refused the ask.
   */
  async ask(message: string, count: number, comments: CommentId[] = []): Promise<boolean> {
    if (this.busy || this.queueFull()) return false;
    // The context reads the selected elements now: one that React replaced is found first.
    this.refindPins();
    const target = this.target();
    const ask = this.thread.asks?.find((a) => a.id === target);
    // A message to an ask with no selection reads the elements that the ask selected.
    const els =
      this.pins.length || !ask
        ? this.pins
        : findMarked({ stamps: this.frames().find((f) => f.ask === target)?.selected ?? [] }, this.host);
    const context = pageContext(els, { host: this.host, scheme: this.pageScheme });
    // A new ask builds on the take that serves the selection, else the take shown last.
    // With none, it starts from the files on disk.
    const base = ask ? undefined : this.baseTake();
    const title = ask ? "" : askTitleFor(this.pins[0]);
    this.glideToNextAsk(true);
    this.busy = "ask";
    this.render();
    try {
      const out = await this.client.call("POST ask", {
        message,
        count: Math.max(1, Math.min(MAX_TAKES, count)),
        ...(base ? { base: base.id } : {}),
        context,
        ...(comments.length ? { comments } : {}),
        ...(ask ? { ask: ask.id } : {}),
        ...(title ? { title } : {}),
      });
      if (out.queued) {
        this.showToast(
          out.queued === 1
            ? "Queued. It starts when a run that works ends."
            : `Queued, ${out.queued} in line. Each ask starts when a run before it ends.`,
        );
      }
      // A new ask is the selected one from now on: its chat shows.
      if (!ask) {
        this.keepRoute(out.run);
        this.setAsk(out.run);
      }
      this.pins = [];
      this.quick = false;
      this.quickAsk = "";
      this.quickNear = "";
      this.count = this.takes;
      this.mode = "idle";
      this.tab = "thread";
      store.set("tab", "thread");
      return true;
    } catch (e) {
      this.glideToNextAsk(false);
      this.showToast((e as Error).message);
      return false;
    } finally {
      this.busy = "";
      this.render();
    }
  }

  /**
   * Moves an option of a take from its take message. Onsite rewrites the
   * value in the take's file, and the page updates by HMR. No agent call.
   * Resolves false when the move did not land.
   */
  async setOption(take: TakeView, option: string, value: OptionValue): Promise<boolean> {
    if (this.busy) return false;
    try {
      await this.client.call("POST option", { take: take.id, option, value });
      return true;
    } catch (e) {
      this.showToast((e as Error).message);
      return false;
    }
  }

  /**
   * The options that the person moved on a take, in its take message, with
   * their values; none when its options block does not show.
   */
  movedOptions(t: TakeView): Moved[] {
    return this.options?.take.id === t.id ? this.options.moved() : [];
  }

  /**
   * Puts the shown take's options block in its take message after a
   * render (takemsg.ts, optionsBlock). The block lasts while its take and
   * its options stay, so a slider that the person drags and a move that
   * Onsite has not answered yet survive a state update.
   */
  private slotOptions(panel: Element | null) {
    const slot = panel?.querySelector<HTMLElement>("[data-options-slot]");
    const take = slot ? this.thread.takes.find((t) => t.id === slot.getAttribute("data-options-slot")) : undefined;
    if (!slot || !take?.options?.length) {
      this.options?.el.remove();
      this.options = null;
      return;
    }
    if (this.options?.key === optionsKey(take)) this.options.sync(take);
    else {
      this.options?.el.remove();
      // A moved option shows as a chip in the composer: the panel draws again on the next frame.
      this.options = optionsBlock(take, { setOption: (t, id, v) => this.setOption(t, id, v) }, () => this.renderSoon());
    }
    if (this.options.el.parentNode !== slot) slot.append(this.options.el);
  }

  /** Draws the panel on the next frame. Many calls in one frame draw once. */
  private renderSoon() {
    if (this.renderFrame) return;
    this.renderFrame = requestAnimationFrame(() => {
      this.renderFrame = 0;
      if (this.host.isConnected && !this.drag && !this.snapTimer) this.renderMover();
    });
  }

  /** Cancels an ask that waits in the queue. It never started, so nothing changes. */
  async cancel(run: RunId) {
    try {
      await this.client.call("POST cancel", { run });
    } catch (e) {
      this.showToast((e as Error).message);
    }
  }

  /** Stops a working run: the newest one when none is named. The other runs go on. */
  async stop(run: RunId | undefined = this.thread.running.at(-1)) {
    if (!run) return;
    try {
      await this.client.call("POST stop", { run });
    } catch (e) {
      this.showToast((e as Error).message);
    }
  }

  /**
   * Original, apart from the takes: shows the code on disk for this ask, or,
   * when the ask shows the original, its chosen take again. Other asks keep
   * what they show. While a run works, it goes back to a ready
   * take: the chosen one when it is ready, else the first.
   */
  toggleOriginal(ask: RunId) {
    const f = this.frames().find((x) => x.ask === ask);
    if (!f) return;
    if (f.shown) return void this.show("", ask);
    const tab = chosenTab(f, this.picked.get(ask));
    if (tab?.state === "ready" && tab.take) void this.show(tab.take.id);
  }

  /**
   * ⌥H hides every part of Onsite, or shows them again (toggleHideAll):
   * anywhere on the page and in Onsite's composer, but not in the app's
   * own text fields, where it types as usual. It matches the H key, not the
   * character: on a Mac, ⌥H types "˙". Returns true when it used the key.
   */
  private hideKey(e: KeyboardEvent): boolean {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.code !== "KeyH" || e.repeat) return false;
    if (!this.isOurs(e) && this.typing()) return false;
    this.toggleHideAll();
    return true;
  }

  /**
   * ⌥O toggles the original for the selected ask, else for the newest ask
   * with a frame: anywhere on the page and in Onsite's composer, but not
   * in the app's own text fields, where it types as usual. It matches the
   * O key, not the character, so it works on every keyboard layout.
   * Returns true when it used the key.
   */
  private originalKey(e: KeyboardEvent): boolean {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.code !== "KeyO") return false;
    if (!this.isOurs(e) && this.typing()) return false;
    const frames = this.frames();
    const f = frames.find((x) => x.ask === this.askId) ?? frames.findLast((x) => !x.queued || x.takes.length > 0);
    if (!f) return false;
    if (f.tabs.some((t) => t.state === "ready") && !this.busy) this.toggleOriginal(f.ask);
    return true;
  }

  /**
   * Shows a take for its ask, or the original (for the ask of `run` when it
   * is set, else for every ask), by HMR. The other asks keep what they
   * show. The elements it switches get a short unblur.
   */
  async show(take: TakeId | "", run?: RunId) {
    if (this.busy) return;
    const showing = showingOf(this.thread);
    const askOfTake = (id: TakeId) =>
      this.askOf(this.thread.takes.find((t) => t.id === id)?.of ?? id.replace(/-\d+$/, ""));
    // The takes that this switch hides: the ask's shown take, or every shown take.
    const prev =
      take !== ""
        ? showing.filter((id) => askOfTake(id) === askOfTake(take))
        : run
          ? showing.filter((id) => askOfTake(id) === this.askOf(run))
          : showing;
    if (take !== "" ? showing.includes(take) : prev.length === 0) return;
    const chosen = this.thread.takes.find((t) => t.id === take);
    // A stale take was made on older code: showing it may break the page.
    const asked = Boolean(chosen?.stale?.length);
    if (chosen && asked && (!(await this.askFirst(chosen)) || this.busy)) return;
    if (chosen) {
      this.picked.set(this.askOf(chosen.of), chosen.id);
      this.linePick.set(chosen.line, chosen.id);
      // The person chose a take: "Show the original everywhere" has nothing to go back to.
      this.beforeOriginal = null;
    }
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
      const out = await this.client.call("POST show", take === "" && run ? { take, run } : { take });
      // An older server answers no showing: its one take is all that shows.
      this.thread = { ...this.thread, shown: out.take, showing: out.showing ?? (out.take ? [out.take] : []) };
      if (out.files.length) {
        await wait;
        await frame();
        const groups = (marks?.groups ?? []).filter((g) => g.takes.some((id) => id === take || prev.includes(id)));
        this.layer.swap(groups.flatMap((g) => findMarked(g, this.host)));
      }
    } catch (e) {
      this.showToast((e as Error).message);
    } finally {
      this.busy = "";
      this.render();
      if (this.alt !== "off") void this.loadMarks();
      // The render may have put a new control in place of the one that asked: focus it again.
      if (asked && !this.shadow.activeElement) this.question.refocus();
    }
  }

  /**
   * Asks before a stale take shows, in the question card next to the
   * control that asked. Resolves true for Show anyway.
   */
  private askFirst(t: TakeView): Promise<boolean> {
    return this.question.ask({
      label: "Show a take made on older code?",
      text: staleQuestion(t),
      yes: "Show anyway",
    });
  }

  /**
   * What "Show the original everywhere" offers: "original" while
   * a take shows; "back" while every ask shows the original after a press
   * of it, and a take that showed before is still open and not stale; ""
   * when it offers nothing.
   */
  everywhere(): "original" | "back" | "" {
    if (showingOf(this.thread).length > 0) return "original";
    return this.takesBefore().length > 0 ? "back" : "";
  }

  /** The takes that "Show the takes again" brings back, with the take shown last at the end. */
  private takesBefore(): TakeView[] {
    const b = this.beforeOriginal;
    if (!b) return [];
    const ids = [...b.showing.filter((id) => id !== b.shown), ...(b.showing.includes(b.shown) ? [b.shown] : [])];
    return ids
      .map((id) => this.thread.takes.find((t) => t.id === id))
      .filter((t): t is TakeView => t?.state === "open" && !t.stale?.length);
  }

  /**
   * One press shows the original for every ask, and remembers what showed.
   * The next press shows each ask's take again: one switch per ask.
   */
  async toggleEverywhere() {
    if (this.busy) return;
    const now = this.everywhere();
    if (now === "original") {
      const before = { showing: showingOf(this.thread), shown: this.thread.shown };
      await this.show("");
      if (showingOf(this.thread).length === 0) this.beforeOriginal = before;
      return;
    }
    if (now !== "back") return;
    const b = this.beforeOriginal;
    const takes = this.takesBefore();
    this.beforeOriginal = null;
    // A take that went stale meanwhile stays hidden: say why.
    const stale = (b?.showing ?? [])
      .map((id) => this.thread.takes.find((t) => t.id === id))
      .find((t) => t?.state === "open" && t.stale?.length);
    for (const t of takes) await this.show(t.id);
    if (stale) this.showToast(staleToast(stale));
  }

  /**
   * Shows the original for every ask that shows one of these takes: the
   * hold-Alt version menu's Original. One switch when that is every shown
   * take, else one switch per ask.
   */
  async hideTakes(takes: TakeId[]) {
    if (this.busy) return;
    const showing = showingOf(this.thread);
    const hide = showing.filter((id) => takes.includes(id));
    if (hide.length === 0) return;
    if (hide.length === showing.length) return this.show("");
    const asks = new Set(
      hide
        .map((id) => this.thread.takes.find((t) => t.id === id)?.of)
        .filter((r): r is RunId => Boolean(r))
        .map((r) => this.askOf(r)),
    );
    for (const ask of asks) await this.show("", ask);
  }

  async keep(take: TakeView) {
    if (this.busy) return;
    this.busy = "keep";
    this.render();
    try {
      const out = await this.client.call("POST keep", { take: take.id });
      this.noteChange(out.change, take);
      const files = out.files.length ? ` · ${plural(out.files.length, "file")} written` : "";
      this.showToast(`Kept ${versionName(take)}${files}${out.note ? `. ${out.note}` : ""}`, out.change);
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
      this.noteChange(out.change, take);
      this.showToast(`${takeName(take.no)} skipped · no file changed${out.note ? `. ${out.note}` : ""}`);
    } catch (e) {
      this.showToast((e as Error).message);
    } finally {
      this.busy = "";
      this.render();
    }
  }

  /** Remembers the ask of a keep or a skip, so its line shows in that ask's chat. */
  private noteChange(change: string, take: TakeView) {
    this.changeAsks.set(change, this.askOf(take.of));
    const all = [...this.changeAsks].slice(-200);
    store.set("changes", JSON.stringify(Object.fromEntries(all)));
  }

  /**
   * The ask of a keep, a skip or an undo: the one that this tab noted, or
   * the ask of the undone change, else the newest ask with a take of that
   * number in the change's state. "" when none fits.
   */
  changeAsk(e: { id: string; kind?: string; take?: number; undoes?: string }): RunId | "" {
    const known = this.changeAsks.get(e.id);
    if (known) return known;
    if (e.kind === "undo" && e.undoes) {
      const u = this.thread.entries.find((x) => x.id === e.undoes);
      return u ? this.changeAsk(u) : "";
    }
    const want = e.kind === "keep" ? ["kept"] : ["skipped"];
    const take = this.thread.takes.findLast((t) => t.no === e.take && want.includes(t.state));
    return take ? this.askOf(take.of) : "";
  }

  /** Asks again for a stale take: its asks, on the code on disk. The take stays open. */
  async again(take: TakeView) {
    if (this.busy) return;
    this.busy = "again";
    this.render();
    try {
      const out = await this.client.call("POST again", { take: take.id });
      this.showToast(
        `Asked again for ${takeName(take.no)} on the new code${out.queued ? ` · ${queuedTag(out.queued - 1)}` : ""}`,
      );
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
    this.endToast();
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

  /**
   * True when the composer can pin its text as a comment: it needs text and
   * a selected element. A comment starts no run, so a run that works does
   * not stop it.
   */
  canPin(): boolean {
    return !this.busy && this.draft.trim() !== "" && this.pins.length > 0;
  }

  /**
   * Pin as comment: pins the composer's text as a comment on the
   * first selected element. The text and the selection clear, the quick
   * chat closes, and the panel stays as it is.
   */
  async pinComment() {
    const el = this.pins[0];
    const text = this.draft.trim();
    if (!text || this.busy) return;
    if (!el) {
      this.showToast(`Choose an element first: ${altKey()}-click it, then pin.`);
      return;
    }
    this.busy = "comment";
    this.render();
    try {
      const comp = el.getAttribute("data-onsite-comp");
      const out = await this.client.call("POST comment", {
        text,
        stamp: { src: el.getAttribute(SRC_ATTR) ?? "", ...(comp ? { comp } : {}) },
        context: pageContext([el], { host: this.host, scheme: this.pageScheme }),
      });
      // The new state may not be here yet: then the comment is the next number.
      const no = this.thread.comments.findIndex((c) => c.id === out.id) + 1 || this.thread.comments.length + 1;
      this.draft = "";
      this.textarea.value = "";
      this.pins = [];
      this.quick = false;
      this.hover = null;
      this.showToast(`Comment ${no} pinned · it starts no run`);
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

  /** The takes chosen for the export: by default the shown takes (one per ask), else the newest one. */
  exportChosen(): TakeId[] {
    const ids = this.exportable().map((t) => t.id);
    if (this.exportTakes) return this.exportTakes.filter((id) => ids.includes(id));
    const shown = showingOf(this.thread).filter((id) => ids.includes(id));
    if (shown.length > 0) return shown;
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
      await this.loadExport();
      this.render();
    }, ms);
  }

  /**
   * Builds the export's prompt before the Export view opens, so the view
   * opens at its final height. It waits at most `ms`.
   */
  async prepareExport(ms = 400) {
    clearTimeout(this.exportTimer);
    await Promise.race([this.loadExport(), sleep(ms)]);
  }

  private async loadExport() {
    try {
      this.exportOut = await this.client.call("POST export", {
        takes: this.exportChosen(),
        comments: this.exportCommentsChosen(),
      });
    } catch (e) {
      this.exportOut = null;
      this.showToast((e as Error).message);
    }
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

  /**
   * One toast at a time, for 4 s (TOAST_MS). The dock grows into a pill
   * that holds it; with the icon hidden, it shows at the bottom
   * centre. While the pointer or the focus is on it, it stays.
   */
  showToast(text: string, undo?: ChangeId) {
    // While Onsite is hidden, a toast is dropped: the person asked to see only the page.
    if (this.hideAll) return;
    const id = ++this.toastId;
    this.toast = undo ? { text, undo, id } : { text, id };
    this.toastDue = Date.now() + this.toastMs;
    this.armToast(this.toastMs);
    this.render();
  }

  /** Takes the toast away after `ms`, unless the pointer or the focus is on it then: it goes after they leave. */
  private armToast(ms: number) {
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      if (this.toastHeld.pointer || this.toastHeld.focus) return;
      this.endToast();
      this.render();
    }, ms);
  }

  /**
   * The pointer or the focus came onto the toast, or left it. The pointer
   * on the dock counts too: the pill's logo is the dock. When both have
   * left, the toast goes at the end of its time, and not sooner than
   * TOAST_AFTER from now.
   */
  holdToast(kind: "pointer" | "focus", on: boolean) {
    this.toastHeld[kind] = on;
    if (on || !this.toast || this.toastHeld.pointer || this.toastHeld.focus) return;
    this.armToast(Math.max(this.toastDue - Date.now(), Math.min(TOAST_AFTER, this.toastMs)));
  }

  /**
   * The toast goes: a render folds its pill. The pointer may still be on
   * the pill while it folds, and a new toast takes the same pill: so the
   * hold ends when the pill goes (pill.ts, drop). The toast at the bottom
   * centre goes at once, and its hold with it.
   */
  private endToast() {
    clearTimeout(this.toastTimer);
    this.toast = null;
    if (this.pill.shows) return;
    this.toastHeld.pointer = false;
    this.toastHeld.focus = false;
  }

  /** Takes the toast's pill away at once. A toast that still shows grows a new pill at the next render. */
  private dropPill() {
    if (!this.pill.shows) return;
    this.pill.drop();
    this.stale = true;
  }

  // ─── Rendering ───────────────────────────────────────────────────────

  private layerState(): LayerState {
    const frames = this.frames();
    return {
      pageScheme: this.pageScheme,
      hover: this.hover,
      pins: this.pins.map((el) => ({ el, id: this.markOf(el).id })),
      comments: this.thread.comments,
      chosen: this.chosen,
      openComment: this.openComment,
      takes: this.thread.takes,
      showing: showingOf(this.thread),
      alt: this.alt,
      altMarks: this.altMarks,
      altMenu: this.altMenu,
      avoid: this.panelBox(),
      frames,
      selected: frames.some((f) => f.ask === this.askId) ? this.askId : "",
      chatOpen: this.open && this.tab === "thread",
      news: this.news(),
      titleOf: (run) => this.titleOf(run),
      frameMarks: this.frameMarks,
      liveMarks: this.liveMarks,
      busy: Boolean(this.busy),
      framePrefs: this.framePrefs,
    };
  }

  /**
   * Draws the dock, the panel when it is open, the toast and the page layer
   * from the state. During a drag or a snap, the dock and the panel wait:
   * drawing them again would drop the drag's pointer capture or the snap's
   * transition. They are drawn when it ends.
   */
  render() {
    // The refine chip that the person dropped comes back once its take no longer shows.
    if (this.refineDropped && !showingOf(this.thread).includes(this.refineDropped)) this.refineDropped = "";
    this.holdSteps();
    const reduced = reducedMotion();
    const media = reduced ? "all" : "not all";
    // Docked, the panel's host in the studio takes the same scheme and motion.
    const hosts = [{ host: this.host, reduced: this.reducedStyle }, ...(this.deck ? [this.deck] : [])];
    for (const x of hosts) {
      x.host.dataset.scheme = this.panelScheme();
      x.host.dataset.motion = reduced ? "reduce" : "full";
      if (x.reduced.media !== media) x.reduced.media = media;
    }
    // Hide Onsite: the CSS on this host hides all but the dock. The studio's host keeps its docked panel.
    this.host.toggleAttribute("data-hide-all", this.hideAll);
    // The logo moves while a run works, and settles on its corners when the run ends.
    this.logo.update(this.anyRunning(), this.working, reduced);
    // With the icon hidden, or with no dock in the side-by-side page, the toast shows at the bottom centre.
    const noDock = this.hidden || this.deck !== null;
    if (noDock && this.pill.shows) this.pill.drop();
    if (this.drag || this.snapTimer) this.stale = true;
    else this.renderMover();
    this.renderQuick();
    this.iconTip.refresh();
    this.tickList();
    const toast = noDock ? renderToast(this) : null;
    morphChildren(this.extras, toast ? [toast] : []);
    if (this.pill.shows) this.setTip(false);
    this.place();
    this.layer.draw();
    this.placePill();
    // A new logo takes the brackets' place at once, not one frame later.
    this.logo.paint();
  }

  /** Puts what a run does now, from a text event, on the state's live reply of the run. */
  private putNow(e: WsEvents["onsite:text"]) {
    const had = this.thread.live?.find((l) => l.run === e.run);
    const next: LiveReply = { run: e.run, text: e.text };
    if (had?.labels) next.labels = had.labels;
    if (e.step) next.step = e.step;
    if (e.dataAt) next.dataAt = e.dataAt;
    const live = had
      ? (this.thread.live ?? []).map((l) => (l === had ? next : l))
      : [...(this.thread.live ?? []), next];
    this.thread = { ...this.thread, live };
  }

  /** The step lines of what the working runs do now (liveStepText). */
  private nowLines(): string {
    const now = Date.now();
    return this.thread.running
      .map((r) =>
        liveStepText(
          this.thread.live?.find((l) => l.run === r),
          true,
          now,
        ),
      )
      .join("\n");
  }

  /** The time of the selected ask's run that works, as its chat's header shows it (takebar.ts, headTime). */
  private workTime(): string {
    return this.askId ? (this.takeBar(this.askId)?.time ?? "") : "";
  }

  /**
   * Draws again when what a working run does now reads differently, such
   * as a new size, "Waiting for Claude" with its time, or the time of the
   * selected ask's run in its chat's header. While a run works, it checks
   * each second, so those times count up.
   */
  private checkNow(draw = true) {
    const key = `${this.nowLines()}\n${this.workTime()}`;
    if (key !== this.nowKey) {
      this.nowKey = key;
      if (draw) this.render();
    }
    if (this.thread.running.length === 0) {
      clearTimeout(this.nowTimer);
      this.nowTimer = 0;
      return;
    }
    if (this.nowTimer) return;
    this.nowTimer = window.setTimeout(() => {
      this.nowTimer = 0;
      this.checkNow();
    }, 1000);
  }

  /**
   * While the panel shows the list of asks and a run works, the list draws
   * again each second, so the time of each working ask counts up.
   */
  private tickList() {
    const ticks = this.open && this.tab === "thread" && !this.selectedAsk() && this.thread.running.length > 0;
    if (!ticks) {
      clearTimeout(this.listTimer);
      this.listTimer = 0;
      return;
    }
    if (this.listTimer) return;
    this.listTimer = window.setTimeout(() => {
      this.listTimer = 0;
      if (!this.drag && !this.snapTimer) this.renderMover();
      this.tickList();
    }, 1000);
  }

  /**
   * Draws the dock and the panel. The parts that stay stay on the page and
   * only change where they differ (dom.ts, morph), so the spinner turns on,
   * a selection in the thread holds and the thread keeps its scroll
   *. The thread follows new lines while it is at the bottom. When
   * the person reads further up, the line they read stays where it is
   *. Changes and Export keep their scroll.
   */
  private renderMover() {
    this.stale = false;
    const before = this.mover.querySelector<HTMLElement>(".panel");
    const body = before?.querySelector<HTMLElement>(".body") ?? null;
    const hold = this.holdScroll;
    this.holdScroll = false;
    const opening = this.open && !this.wasOpen;
    this.wasOpen = this.open;
    const view = this.open ? this.tab : "";
    const viewWas = this.viewWas;
    this.viewWas = view;
    // Only the thread sticks to its bottom. A view that fits is at its bottom too, so a diff that opens would pull it down.
    const stick = !hold && (!body || (viewWas === "thread" && atEnd(body)));
    // The reader's place: the parts of the thread at the top of its view, to put back after the render.
    const reading = body && !stick && !hold && !this.glide && viewWas === "thread" && view === "thread";
    const places = reading ? readPlaces(body) : [];
    // Changes and Export open over the thread: the thread keeps its place for Back.
    if (viewWas === "thread" && view !== "thread")
      this.threadScroll = view && body ? { top: body.scrollTop, stick } : null;
    // A new panel or another view can put new elements in place of the focused one: the focus goes back to its like.
    // That holds for the textarea, the dock and the header's grip, so Shift and an arrow key can move them again.
    const active = this.uiRoot.activeElement;
    // The composer's icon buttons keep the focus too, so Enter on Takes can step the count again.
    const handles = [".dock", ".dockmore", ".grip", "[data-menu-button]"];
    const tipKey = active && this.mover.contains(active) ? (active as HTMLElement).dataset?.tipKey : undefined;
    const focused =
      active === this.textarea
        ? "textarea"
        : tipKey
          ? `[data-tip-key="${CSS.escape(tipKey)}"]`
          : (handles.find((sel) => active?.matches(sel) && this.mover.contains(active)) ?? "");
    // A control of the panel that a render drops, with no like: the focus goes to the textarea.
    const inPanel = Boolean(active && before?.contains(active));
    const { selectionStart, selectionEnd } = this.textarea;
    // The docked panel has no dock: the studio's frame holds the page, and the column holds the panel.
    const noDock = this.hidden || this.deck !== null;
    const dock = noDock ? [] : renderDock(this);
    // The toast's pill lies under the dock. It stays one element while it grows, shows and folds.
    const pill = noDock ? null : this.pill.sync(this.toast ? renderToast(this) : null);
    morphChildren(this.mover, [...(pill ? [pill] : []), ...dock, this.open ? renderPanel(this, opening) : this.tipEl]);
    const panel = this.mover.querySelector<HTMLElement>(".panel");
    this.slotText(panel);
    this.slotOptions(panel);
    // A new panel gets its place and width first: the scroll and the text's height depend on its width.
    if (panel && panel !== before) this.place();
    if (this.uiRoot.activeElement === active) {
      // The focused element stayed.
    } else if (focused === "textarea" && this.textarea.isConnected) {
      this.textarea.focus({ preventScroll: true });
      this.textarea.setSelectionRange(selectionStart, selectionEnd);
    } else if (focused || inPanel) {
      // Not a new focus: the tooltip keeps the state it had. Keys keep a
      // button that does something else from taking the focus: after Send
      // it goes to Queue, never to Stop. It never falls out of the panel.
      this.refocusing = true;
      const like = focused ? this.mover.querySelector<HTMLElement>(focused) : null;
      (like ?? (inPanel && panel?.contains(this.textarea) ? this.textarea : null))?.focus({ preventScroll: true });
      this.refocusing = false;
    }
    const next = panel?.querySelector<HTMLElement>(".body");
    if (next && view !== viewWas) {
      // A new panel shows the thread at its bottom. Back from Changes or Export finds the thread where it was.
      const t = view === "thread" && viewWas ? this.threadScroll : null;
      next.scrollTop = view !== "thread" ? 0 : !t || t.stick ? next.scrollHeight : t.top;
    } else if (next && this.glide) {
      // The glide to a new ask moves the thread (glideDown).
    } else if (next && stick) next.scrollTop = next.scrollHeight;
    else if (next && places.length) keepPlace(next, places);
    // A new ask that the person sent shows: the thread glides down to it. With the panel closed, nothing waits.
    if (!next) this.sentAfter = null;
    else if (view === "thread" && this.sentAfter !== null && this.lastAsk() !== this.sentAfter) {
      this.sentAfter = null;
      if (!atEnd(next)) this.glideDown(next);
    }
    if (this.open) this.fitText();
  }

  /** The newest ask in the thread, or "". */
  private lastAsk(): string {
    return this.thread.entries.findLast((e) => e.who === "person")?.id ?? "";
  }

  /**
   * Scrolls the thread to its bottom: a short glide, or a jump with
   * reduced motion. The glide aims at the bottom of each frame, so it
   * follows a reply that grows meanwhile. A scroll of the person's
   * own (the wheel, a touch, the scroll bar) stops it.
   */
  private glideDown(body: HTMLElement) {
    this.stopGlide();
    if (reducedMotion()) {
      body.scrollTop = body.scrollHeight;
      return;
    }
    const from = body.scrollTop;
    const start = performance.now();
    const own = ["wheel", "touchstart", "pointerdown"] as const;
    const opts = { passive: true };
    const stop = () => this.stopGlide();
    for (const ev of own) body.addEventListener(ev, stop, opts);
    this.glideEnd = () => {
      for (const ev of own) body.removeEventListener(ev, stop);
    };
    const step = (now: number) => {
      // The person closed the panel or opened another view: the glide stops.
      if (!body.isConnected || !this.open || this.tab !== "thread") return this.stopGlide();
      const k = Math.min(1, (now - start) / MOTION.glide);
      const to = body.scrollHeight - body.clientHeight;
      body.scrollTop = from + (to - from) * (1 - (1 - k) ** 3);
      if (k < 1) this.glide = requestAnimationFrame(step);
      else this.stopGlide();
    };
    this.glide = requestAnimationFrame(step);
  }

  /** Stops the thread's glide (glideDown), if one runs. */
  private stopGlide() {
    cancelAnimationFrame(this.glide);
    this.glide = 0;
    this.glideEnd();
    this.glideEnd = () => {};
  }

  /**
   * Draws the quick chat while it is open and the panel is closed. The card
   * stays across renders (dom.ts, morph). The textarea moves into a new
   * card; moving it drops its focus, so keep it.
   */
  private renderQuick() {
    if (this.quick && (this.open || this.pins.length === 0)) this.quick = false;
    if (!this.quick) {
      this.quickWas = false;
      this.quickRefocus = false;
      this.quickSide = null;
      if (this.quickBox.firstChild) this.quickBox.replaceChildren();
      return;
    }
    const active = this.shadow.activeElement;
    const focused = active === this.textarea;
    const tipKey = active instanceof HTMLElement && this.quickBox.contains(active) ? active.dataset.tipKey : undefined;
    const inCard = Boolean(active && this.quickBox.contains(active));
    const { selectionStart, selectionEnd } = this.textarea;
    morphChildren(this.quickBox, [renderQuick(this, !this.quickWas)]);
    this.quickWas = true;
    const card = this.quickBox.firstElementChild as HTMLElement;
    // The width first: the text fits its height to it.
    card.style.width = `${quickWidth(viewport())}px`;
    this.slotText(card);
    if (this.shadow.activeElement === active) {
      // The focused element stayed.
    } else if (focused) {
      this.textarea.focus({ preventScroll: true });
      this.textarea.setSelectionRange(selectionStart, selectionEnd);
    } else if (inCard) {
      // As in the panel (renderMover): the focus goes to the button's like, else to the textarea.
      const like = tipKey ? card.querySelector<HTMLElement>(`[data-tip-key="${CSS.escape(tipKey)}"]`) : null;
      (like ?? (card.contains(this.textarea) ? this.textarea : null))?.focus({ preventScroll: true });
    }
    this.fitText();
    this.placeQuick();
  }

  /**
   * Puts the reply so far in place, without a whole render. It has the
   * final reply's paragraphs and lines. The paragraphs that stay
   * stay, and a text that grows takes only the new piece at its end
   * (dom.ts, morph), so a selection in it holds. A thread at the
   * bottom follows it.
   */
  private renderLive(run: RunId) {
    const el = this.ui.querySelector<HTMLElement>(`[data-live="${CSS.escape(run)}"]`);
    const text = this.live.get(run);
    if (!el || text === undefined) return this.render();
    const body = this.ui.querySelector<HTMLElement>(".body");
    // Read before the text grows: a long piece of text at once must not leave the bottom behind.
    const stick = body ? atEnd(body) : false;
    morphChildren(el, liveReply(text));
    if (body && stick) body.scrollTop = body.scrollHeight;
  }

  /** Updates Send and Pin as comment as the person types, without a whole render. They are aria-disabled (views.ts, iconButton). */
  private renderComposerState() {
    const off = (sel: string, yes: boolean) => {
      const b = this.ui.querySelector<HTMLElement>(sel);
      if (!b) return;
      if (yes) b.setAttribute("aria-disabled", "true");
      else b.removeAttribute("aria-disabled");
    };
    off("[data-send]", !this.canSend());
    off("[data-pin-comment]", !this.canPin());
  }

  /** Removes the overlay from the page. */
  destroy() {
    this.question.close(false);
    for (const c of this.cleanups) c();
    this.stopScheme();
    this.pill.drop();
    this.logo.stop();
    setMotion("system");
    clearTimeout(this.toastTimer);
    cancelAnimationFrame(this.renderFrame);
    clearTimeout(this.changesTimer);
    clearTimeout(this.exportTimer);
    clearTimeout(this.tipTimer);
    clearTimeout(this.snapTimer);
    clearTimeout(this.frameTimer);
    clearTimeout(this.listTimer);
    clearTimeout(this.holdTimer);
    clearTimeout(this.nowTimer);
    this.stopGlide();
    this.unmountDeck();
    this.host.remove();
  }
}

const stateOf = (t: TakeView) => `${t.id}:${t.state}`;

/** The page's address within the app: path, query and hash. */
const here = () => `${location.pathname}${location.search}${location.hash}`;

/** True when a scroll box is at its bottom, or less than 24 px from it. A box that fits is at its bottom. */
const atEnd = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < 24;

/** A part of the thread, and the distance from the top of the thread's view to its top. */
interface Place {
  /** The `data-key` of its turn, or of the line between turns. */
  line: string;
  /** Its first class in the turn, such as "reply", or "step:3". Empty for the line itself. */
  part: string;
  y: number;
}

/**
 * The parts of the thread from the top of its view down: the first part
 * there, and after it the next parts that are not a step. Each turn's ask,
 * steps, reply and status are parts. When a run ends, its steps fold and
 * its reply is a new element. The reply's place still finds it (keepPlace).
 * A live reply in view comes first: the person reads it, and the steps'
 * line above it folds into a line of another height when the run ends.
 */
function readPlaces(body: HTMLElement): Place[] {
  const top = body.getBoundingClientRect().top;
  const bottom = body.getBoundingClientRect().bottom;
  const out: Place[] = [];
  for (const live of body.querySelectorAll<HTMLElement>(".thread > .turn > .reply[data-live]")) {
    const r = live.getBoundingClientRect();
    const turn = live.parentElement!;
    if (r.bottom > top && r.top < bottom) out.push({ line: turn.dataset.key ?? "", part: "reply", y: r.top - top });
  }
  for (const line of body.querySelectorAll<HTMLElement>(".thread > [data-key]")) {
    if (line.getBoundingClientRect().bottom <= top) continue;
    const parts = line.classList.contains("turn") ? [...line.children] : [line];
    for (const p of parts) {
      const steps = p.classList.contains("steps") ? [...p.children] : [p];
      for (const [i, el] of steps.entries()) {
        const step = el !== p;
        // After the first part, a step does not count: the steps fold when the run ends.
        if ((step && out.length) || el.getBoundingClientRect().bottom <= top) continue;
        const part = p === line ? "" : step ? `step:${i}` : (p.classList[0] ?? "");
        out.push({ line: line.dataset.key ?? "", part, y: el.getBoundingClientRect().top - top });
        if (out.length >= 4) return out;
      }
    }
  }
  return out;
}

/** Scrolls the thread so that the first of the places that is still there is where it was. */
function keepPlace(body: HTMLElement, places: Place[]) {
  const top = body.getBoundingClientRect().top;
  for (const p of places) {
    const line = body.querySelector<HTMLElement>(`.thread > [data-key="${CSS.escape(p.line)}"]`);
    const [kind, no] = p.part.split(":");
    const el = !p.part
      ? line
      : kind === "step"
        ? (line?.querySelector(`:scope > .steps > :nth-child(${Number(no) + 1})`) ?? null)
        : (line?.querySelector(`:scope > .${CSS.escape(kind ?? "")}`) ?? null);
    if (!el) continue;
    const dy = el.getBoundingClientRect().top - top - p.y;
    if (Math.abs(dy) >= 1) body.scrollTop += dy;
    return;
  }
}

/** How many writes the working runs have made: their frames grow with each one. */
const writes = (s: ThreadState) =>
  s.entries
    .filter((e) => e.who === "person" && s.running.includes(e.id))
    .reduce((n, e) => n + (e.steps ?? []).filter((x) => x.take).length, 0);

/** A take's name with its version after the first: "Take 2", "Take 2 v3". */
const versionName = (t: TakeView) => `${takeName(t.no)}${t.version > 1 ? ` v${t.version}` : ""}`;

/** A number of takes from 1 to MAX_TAKES; 1 for anything else. */
function clampTakes(v: unknown): number {
  return typeof v === "number" && Number.isInteger(v) ? Math.max(1, Math.min(MAX_TAKES, v)) : 1;
}

/** A number of runs at once from 1 to MAX_RUNNING; the default for anything else. */
function clampRuns(v: unknown): number {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_RUNNING ? v : DEFAULT_RUNS_AT_ONCE;
}
