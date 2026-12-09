// The overlay's styles, from the design canvas ("Prototype", "Graphite",
// "Motion spec"). They live in the shadow root, so they never reach the
// app. The tokens are Graphite's, named --os-*: one set of names, two
// schemes. The panel takes the overlay's scheme (auto, or pinned in
// Settings); the page layer always takes the page's scheme.

import { FRAME_LINE } from "./frames.ts";
import { SCROLL_AREAS } from "./wheel.ts";

/** Graphite, dark: the overlay on a dark page. */
export const DARK = {
  panel: "#17181b",
  surface: "#1f2024",
  soft: "#1b1c20",
  seg: "#26272c",
  ink: "#eceae6",
  muted: "#a3a09a",
  line: "#2e2f34",
  hover: "rgba(255,255,255,.06)",
  accent: "#f2a65e",
  "accent-hover": "#f6b97c",
  "on-accent": "#2a1403",
  "accent-text": "#f2a65e",
  mark: "#f2a65e",
  "mark-tint": "rgba(242,166,94,.10)",
  "on-mark": "#2a1403",
  bubble: "#2f3036",
  "on-bubble": "#eceae6",
  "chip-bg": "#3a2a1a",
  "chip-ink": "#f6c591",
  add: "#6fd49b",
  del: "#ff8a7a",
  shadow: "0 24px 60px rgba(0,0,0,.6)",
  "shadow-sm": "0 1px 2px rgba(0,0,0,.4)",
  "shadow-md": "0 8px 24px rgba(0,0,0,.45)",
};

/** Graphite, light: the overlay on a light page. */
export const LIGHT: typeof DARK = {
  panel: "#f7f7f6",
  surface: "#ffffff",
  soft: "#f1f1ef",
  seg: "#e8e8e6",
  ink: "#17181b",
  muted: "#5e5c58",
  line: "#deddda",
  hover: "rgba(0,0,0,.05)",
  accent: "#f2a65e",
  "accent-hover": "#ee9746",
  "on-accent": "#2a1403",
  "accent-text": "#9a4f0b",
  mark: "#c96a10",
  "mark-tint": "rgba(201,106,16,.08)",
  "on-mark": "#1d0f02",
  bubble: "#17181b",
  "on-bubble": "#eceae6",
  "chip-bg": "#f6e3cc",
  "chip-ink": "#6b3608",
  add: "#1f7a4a",
  del: "#c0262d",
  shadow: "0 24px 60px rgba(17,18,20,.18)",
  "shadow-sm": "0 1px 2px rgba(17,18,20,.14)",
  "shadow-md": "0 8px 24px rgba(17,18,20,.16)",
};

/** A scheme's tokens as CSS custom properties, such as `--os-panel:#17181b;`. */
export const vars = (t: typeof DARK) =>
  Object.entries(t)
    .map(([k, v]) => `--os-${k}:${v};`)
    .join("");

/** The one motion curve. */
export const EASE = "cubic-bezier(.2,.8,.2,1)";

/** Every motion of the overlay, in milliseconds (Motion spec). */
export const MOTION = {
  panel: 180,
  step: 140,
  flash: 720,
  swap: 160,
  alt: 90,
  press: 80,
  /** The dock and the panel glide into a new anchor. */
  snap: 240,
  /** The thread glides down to an ask that the person sent. */
  glide: 240,
  /** The dock's tooltip fades and lifts in. */
  tip: 140,
  /** With reduced motion, the flash is a still outline for this long. */
  stillFlash: 900,
  /** The dashed border of a working frame moves one dash in this long. */
  ants: 900,
  /** A take's tag on the bar pulses once when the take becomes ready. */
  ready: 900,
  /** The ⌥ hover box glides and resizes to the next element. */
  hover: 200,
  /** The dock stretches into the toast's pill, and the pill grows or shrinks to new words. */
  pillGrow: 260,
  /** The pill's words fade in this long, this long after the pill starts to grow. */
  pillWords: 200,
  pillWordsAfter: 120,
  /** When the toast goes, the words fade out this long, and then the pill folds back into the dock this long. */
  pillWordsOut: 100,
  pillFold: 220,
  /** With reduced motion, the pill fades in and out at its width. */
  pillFadeIn: 200,
  pillFadeOut: 150,
};

const SANS = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export const css = `
:host { all: initial; }
:host([data-scheme="dark"]), .page[data-scheme="dark"] { ${vars(DARK)} }
:host([data-scheme="light"]), .page[data-scheme="light"] { ${vars(LIGHT)} }
*, *::before, *::after { box-sizing: border-box; }
.ui, .page { font-family: ${SANS}; color: var(--os-ink); -webkit-font-smoothing: antialiased; font-size: 13px; line-height: 1.4; }
.mono { font-family: ${MONO}; }
button { font: inherit; color: inherit; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
[hidden] { display: none !important; }

/* Buttons */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; padding: 0 12px; border-radius: 8px;
  border: 1px solid var(--os-line); background: var(--os-surface); color: var(--os-ink); font: 500 13px/1 ${SANS}; cursor: pointer;
  white-space: nowrap; flex: 0 0 auto;
  transition: background-color .12s ${EASE}, border-color .12s ${EASE}, color .12s ${EASE}, transform ${MOTION.press}ms ${EASE}; }
.btn:hover { background: var(--os-hover); }
.btn:active { transform: scale(.96); }
.btn:disabled { opacity: .5; cursor: default; transform: none; }
.btn[aria-pressed="true"] { background: var(--os-ink); border-color: var(--os-ink); color: var(--os-panel); }
.btn .key { font-family: ${MONO}; opacity: .65; font-size: 11px; }
.primary { background: var(--os-accent); border-color: var(--os-accent); color: var(--os-on-accent); font-weight: 600; }
.primary:hover { background: var(--os-accent-hover); border-color: var(--os-accent-hover); }
.ghost { border-color: transparent; background: transparent; }
.ghost:hover { background: var(--os-hover); }
.icon { width: 36px; padding: 0; }
.link { border: 0; background: none; padding: 0; color: var(--os-accent-text); font: 500 12px/1.4 ${SANS}; cursor: pointer; }
.link:hover { text-decoration: underline; }
.btn:focus-visible, .tab:focus-visible, .seg button:focus-visible, .link:focus-visible, .altlabel:focus-visible,
.menu button:focus-visible, .cpin:focus-visible, .row:focus-visible, textarea:focus-visible, .check input:focus-visible, .grip:focus-visible {
  outline: 2px solid var(--os-accent); outline-offset: 2px; }

/* Segmented controls */
.seg { display: flex; flex-wrap: nowrap; padding: 3px; gap: 2px; border-radius: 9px; background: var(--os-seg); min-width: 0; }
.seg button { flex: 1 0 auto; min-height: 32px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: var(--os-muted);
  font: 500 12.5px/1 ${SANS}; cursor: pointer; white-space: nowrap; transition: background-color .14s ${EASE}, color .14s ${EASE}; }
.seg button:hover { color: var(--os-ink); }
.seg button[aria-pressed="true"] { background: var(--os-surface); color: var(--os-ink); box-shadow: var(--os-shadow-sm); }
.seg button:disabled { cursor: default; opacity: .6; }
.seg.small button { min-height: 26px; padding: 0 8px; font-size: 12px; }

/* Chips */
.chip { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border-radius: 5px; background: var(--os-chip-bg);
  color: var(--os-chip-ink); font: 500 11.5px/1 ${MONO}; white-space: nowrap; max-width: 100%; }
.chip > span { overflow: hidden; text-overflow: ellipsis; }
.chip button { border: 0; background: none; padding: 0 0 0 2px; color: inherit; font: 600 13px/1 ${SANS}; cursor: pointer; opacity: .7; }
.chip button:hover { opacity: 1; }
.chip-dark { display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: 5px; background: rgba(255,255,255,.12);
  color: var(--os-on-bubble); font: 500 11px/1 ${MONO}; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; }

/* The mover holds the dock and the panel. A drag moves it with a transform;
   the code sets each box's place for the anchor (dock.ts). */
.mover { position: fixed; inset: 0; pointer-events: none; }
.mover.dragging, .mover.dragging * { cursor: grabbing !important; }
.snapping { transition: transform ${MOTION.snap}ms ${EASE} !important; }
.snaphint { position: fixed; width: 48px; height: 48px; border-radius: 50%; border: 1.5px dashed var(--os-accent); background: var(--os-mark-tint);
  pointer-events: none; opacity: .8; animation: os-fade ${MOTION.alt}ms ${EASE}; }

/* Dock */
.dock { position: fixed; display: inline-flex; touch-action: none; user-select: none; -webkit-user-select: none; align-items: center; justify-content: center; width: 48px; height: 48px;
  padding: 0; border-radius: 50%; border: 1px solid var(--os-line); background: var(--os-panel); cursor: pointer; box-shadow: var(--os-shadow);
  transition: transform .12s ${EASE}, background-color .2s ${EASE}, border-color .2s ${EASE}; pointer-events: auto; }
.dock:hover { transform: scale(1.06); }
.dock:active { transform: scale(.96); }
.dock:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 3px; }
/* Hide Onsite (⌥H): all of Onsite hides but the dock, which stays small and faded with an eye-off, to show Onsite again.
   The parts keep their state under display: none, so they come back as they were. The studio's docked panel has its own host. */
:host([data-hide-all]) > :not(style):not(.ui), :host([data-hide-all]) .ui > :not(.mover),
:host([data-hide-all]) .mover > :not(.dock) { display: none !important; }
.dock.away { scale: .75; opacity: .4; box-shadow: none; color: var(--os-ink); }
.dock.away:hover, .dock.away:focus-visible { opacity: .9; }
.dock .badge { position: absolute; top: -4px; right: -4px; display: inline-flex; align-items: center; justify-content: center; min-width: 20px;
  height: 20px; padding: 0 5px; border-radius: 10px; background: var(--os-accent); color: var(--os-on-accent); border: 2px solid var(--os-panel);
  font: 700 11px/1 ${SANS}; }
.dotpulse { transform-origin: center; transform-box: fill-box; animation: os-dotpulse 1.4s ${EASE} infinite; }

/* The menu button on the dock's corner: it shows on hover or focus, and stays a moment so the pointer can reach it */
.dockmore { position: fixed; z-index: 1; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0;
  border-radius: 50%; border: 1px solid var(--os-line); background: var(--os-panel); color: var(--os-ink); cursor: pointer;
  box-shadow: var(--os-shadow-sm); pointer-events: auto; opacity: 0; visibility: hidden;
  transition: opacity ${MOTION.tip}ms ${EASE}, visibility 0s linear 400ms; }
.dock:hover + .dockmore, .dock:focus-visible + .dockmore, .dockmore:hover, .dockmore:focus-visible, .dockmore[aria-expanded="true"] {
  opacity: 1; visibility: visible; transition-delay: 0s; }
.dockmore:hover { background: var(--os-surface); }
.dockmore:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 2px; }

/* The toast's pill (pill.ts): it grows out of the dock and lies under it, so the dock's logo is at its end.
   The code sets its place, width and height. The words sit beside the dock, at a width the code sets, and the pill
   clips them while it grows. */
.dockpill { position: fixed; overflow: hidden; border-radius: 24px; border: 1px solid var(--os-line); background: var(--os-panel);
  box-shadow: var(--os-shadow); color: var(--os-ink); font-size: 13px; pointer-events: auto; }
.dockpill > .toast { position: absolute; top: 0; bottom: 0; display: flex; align-items: center; gap: 10px; white-space: nowrap; }
.dockpill[data-side="left"] > .toast { right: 47px; padding: 0 4px 0 16px; }
.dockpill[data-side="right"] > .toast { left: 47px; padding: 0 16px 0 4px; }
.dockpill[data-side="right"] > .toast:not(.plain) { padding-right: 6px; }
.dockpill > .toast > span { flex: 0 1 auto; min-width: 0; line-height: 18px; overflow: hidden; }
.dockpill > .toast .btn { flex: 0 0 auto; }
/* A long message wraps to two lines, then ends with "…". The whole text stays in the toast for screen readers. */
.dockpill > .toast[data-wrap] { white-space: normal; }
.dockpill > .toast[data-wrap] > span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
/* While the pill shows, the dock drops its own circle: the pill's end is the circle. The logo and its pulse stay as they
   are, the dock does not grow on hover, and the badge and the ⋯ beside the dock hide. */
.mover[data-pill] > .dock { background-color: transparent; border-color: transparent; box-shadow: none; transition: none; }
.mover[data-pill] > .dock:hover, .mover[data-pill] > .dock:active { transform: none; }
.mover[data-pill] > .dock .badge { visibility: hidden; }
.mover[data-pill] > .dockmore { opacity: 0; visibility: hidden; transition: none; }

/* The menu on the Onsite button (menu.ts): a root list, and Skills, Presets and Settings as sections */
.smenu { position: fixed; display: flex; flex-direction: column; border-radius: 12px; background: var(--os-panel); border: 1px solid var(--os-line);
  box-shadow: var(--os-shadow); color: var(--os-ink); overflow: hidden; pointer-events: auto; }
.smenu.opening { animation: os-pop ${MOTION.panel}ms ${EASE}; }
.mover[data-row="top"] ~ .smenu.opening { animation-name: os-drop; }
/* Over the open panel, the menu drops from the ⋯ button in the panel's header. */
.smenu[data-over].opening { animation-name: os-drop; }
.mbrand { display: flex; align-items: center; gap: 7px; padding: 12px 14px 6px; font: 700 13px/1 ${SANS}; letter-spacing: -.01em; }
.mbrand .mhint { margin-left: auto; font-weight: 500; }
.mlist { display: flex; flex-direction: column; padding: 4px 6px 6px; }
.mitem { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 10px; border: 0; border-radius: 7px; background: transparent;
  color: var(--os-ink); font: 500 13px/1 ${SANS}; cursor: pointer; text-align: left; }
.mitem:hover, .mitem:focus-visible { background: var(--os-hover); }
.mitem svg { flex: 0 0 auto; color: var(--os-muted); }
.mitem .grow { flex-grow: 1; }
.mhint { font: 500 11.5px/1.3 ${SANS}; color: var(--os-muted); }
.msep { height: 1px; margin: 4px 8px; background: var(--os-line); }
.mhead { display: flex; align-items: center; gap: 4px; padding: 8px 10px 8px 6px; border-bottom: 1px solid var(--os-line); }
.mhead h2 { margin: 0; font: 600 13.5px/1 ${SANS}; }
.mhead .icon { width: 32px; min-height: 32px; }
.sbody { display: flex; flex-direction: column; gap: 14px; padding: 12px 14px 14px; overflow-y: auto; min-height: 0; }
.mnote { margin: 0; font-size: 12.5px; line-height: 18px; color: var(--os-muted); }
.mgroup { display: flex; flex-direction: column; gap: 6px; }
.mgroup h3 { display: flex; align-items: baseline; gap: 8px; margin: 0; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
  color: var(--os-muted); }
.mgroup h3 .mhint { letter-spacing: 0; text-transform: none; font-weight: 500; font-size: 11px; }
.mgroup > .btn { align-self: flex-start; margin-top: 2px; }
.mrow { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 8px; background: var(--os-surface); border: 1px solid var(--os-line); min-width: 0; }
.mrow .grow { flex-grow: 1; min-width: 0; }
.mrow .icon { width: 30px; min-height: 30px; color: var(--os-muted); }
.mrow .danger { min-height: 30px; padding: 0 8px; color: var(--os-del); font-size: 12px; }
.mname { display: block; font: 600 12.5px/1.3 ${SANS}; color: var(--os-ink); }
.mname .mhint { margin-left: 6px; white-space: nowrap; }
.mname.mono { font: 600 12px/1.3 ${MONO}; }
.mdesc { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 2px; font-size: 12px; line-height: 17px;
  color: var(--os-muted); }
.mrun { display: flex; flex-direction: column; align-items: stretch; flex-grow: 1; min-width: 0; padding: 2px; border: 0; border-radius: 6px; background: none;
  color: inherit; font: inherit; text-align: left; cursor: pointer; }
.mrun:hover .mname { color: var(--os-accent-text); }
.switch { position: relative; flex: 0 0 auto; width: 32px; height: 18px; padding: 0; border: 0; border-radius: 9px; background: var(--os-seg); cursor: pointer;
  box-shadow: inset 0 0 0 1px var(--os-line); transition: background-color .14s ${EASE}; }
.switch .knob { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--os-surface);
  box-shadow: var(--os-shadow-sm); transition: transform .14s ${EASE}; }
.switch[aria-checked="true"] { background: var(--os-accent); box-shadow: none; }
.switch[aria-checked="true"] .knob { transform: translateX(14px); background: #fff; }
.mform { display: flex; flex-direction: column; gap: 10px; }
.mform label, .mfield { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 600; color: var(--os-muted); }
.mform input, .mform textarea, .mset select { width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--os-line); background: var(--os-surface);
  color: var(--os-ink); font: 400 13px/1.4 ${SANS}; outline: none; resize: vertical; }
.mform input:focus-visible, .mform textarea:focus-visible, .mset select:focus-visible { border-color: var(--os-accent); box-shadow: 0 0 0 2px var(--os-mark-tint); }
.mfield .seg { align-self: flex-start; }
.mset { display: flex; flex-direction: column; gap: 6px; }
.mset > label, .mset > span { font-size: 12px; font-weight: 600; color: var(--os-ink); }
.mset .seg { align-self: flex-start; }
.mset .mhint { margin: 0; }
.mset select { appearance: auto; }
.anchors { display: grid; grid-template-columns: repeat(3, 34px); grid-template-rows: repeat(2, 22px); gap: 2px; justify-content: space-between;
  width: 132px; padding: 4px; border-radius: 8px; border: 1px solid var(--os-line); background: var(--os-soft); }
.anchors button { display: flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 5px; background: transparent; cursor: pointer; }
.anchors button:nth-child(-n+3) { align-items: flex-start; }
.anchors button:nth-child(n+4) { align-items: flex-end; }
.anchors button:hover { background: var(--os-hover); }
.anchors .dot { width: 12px; height: 12px; margin: 2px; border-radius: 50%; border: 1.5px solid var(--os-muted); }
.anchors button[aria-pressed="true"] .dot { border-color: var(--os-accent); background: var(--os-accent); }
.minfo { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin: 2px 0 0; padding-top: 12px; border-top: 1px solid var(--os-line); font-size: 12px; }
.minfo dt { color: var(--os-muted); }
.minfo dd { margin: 0; color: var(--os-ink); overflow-wrap: anywhere; }
.mitem:focus-visible, .mrun:focus-visible, .switch:focus-visible, .anchors button:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
.hiddenbar { display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-bottom: 1px solid var(--os-line); background: var(--os-soft);
  font-size: 12px; color: var(--os-muted); }
.hiddenbar .grow { flex-grow: 1; min-width: 0; }
.hiddenbar .link { white-space: nowrap; }

/* The dock's tooltip: the shortcuts */
.tip { position: fixed; display: flex; flex-direction: column; gap: 8px; padding: 10px 12px 11px; border-radius: 10px; background: var(--os-panel);
  border: 1px solid var(--os-line); box-shadow: var(--os-shadow); color: var(--os-ink); pointer-events: none;
  animation: os-tip ${MOTION.tip}ms ${EASE}; }
.mover[data-row="top"] .tip { animation-name: os-tip-down; }
.tip .brand { display: flex; align-items: center; gap: 7px; font: 700 13px/1 ${SANS}; letter-spacing: -.01em; }
.tip dl { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 6px 12px; margin: 0; }
.tip dt { font-size: 12px; color: var(--os-muted); }
.tip dd { display: flex; align-items: center; justify-content: flex-end; gap: 4px; margin: 0; font-size: 11.5px; color: var(--os-muted); white-space: nowrap; }
.tip dd svg { color: var(--os-ink); }
kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 5px;
  border: 1px solid var(--os-line); border-bottom-width: 2px; background: var(--os-surface); color: var(--os-ink); font: 500 12px/1 ${SANS}; }

/* Panel */
.panel { position: fixed; display: flex; flex-direction: column; border-radius: 14px; background: var(--os-panel); border: 1px solid var(--os-line);
  box-shadow: var(--os-shadow); overflow: hidden; pointer-events: auto; transition: background-color .2s ${EASE}, border-color .2s ${EASE}; }
.panel.opening { animation: os-pop ${MOTION.panel}ms ${EASE}; }
.mover[data-row="top"] .panel.opening { animation-name: os-drop; }
.head { display: flex; align-items: center; gap: 6px; padding: 10px 6px 10px 10px; border-bottom: 1px solid var(--os-line); min-width: 0;
  cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
/* The grip is the header's empty space: it fills the row between the icons. */
.grip { align-self: stretch; min-width: 24px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; cursor: grab; flex: 1 1 auto; touch-action: none; }
/* The panel has one height (overlay.ts, place): the body takes the room that the other rows leave, and scrolls. */
.panel > * { flex: 0 0 auto; }
.panel > .body { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; overflow-y: auto; padding: 14px; }
.panel > .body > * { flex: 0 0 auto; }
/* The body's padding is the least it can shrink to. In a short window it gives up most of it, so Changes and Export
   with the take bar leave the composer room. */
@media (max-height: 400px) { .panel > .body { padding-block: 4px; } .panel > .composer { padding-block: 6px 8px; } }
/* A short thread sits at the bottom, by the composer. So when a run ends and its steps fold, the reply stays where it was. */
.panel > .body > .thread { margin-top: auto; }
.scroll { scrollbar-width: thin; scrollbar-color: var(--os-line) transparent; }
.empty { display: flex; flex-direction: column; gap: 10px; padding: 18px 6px; color: var(--os-muted); font-size: 13px; line-height: 20px; }
.empty p { margin: 0; }
.empty .lead { color: var(--os-ink); font-weight: 600; }
/* With no ask yet, the words sit in the middle of the body, so the tall panel does not read as blank. */
.panel > .body > .empty { margin: auto 0; align-self: center; max-width: 300px; text-align: center; }
.muted { color: var(--os-muted); }
.note { margin: 0; font-size: 13px; line-height: 20px; color: var(--os-muted); }

/* Thread */
.thread { display: flex; flex-direction: column; gap: 18px; }
.turn { display: flex; flex-direction: column; gap: 10px; }
.ask { align-self: flex-end; max-width: 90%; padding: 10px 12px; border-radius: 10px 10px 3px 10px; background: var(--os-bubble);
  color: var(--os-on-bubble); font-size: 13px; line-height: 19px; white-space: pre-wrap; overflow-wrap: anywhere; }
.ask .chips { margin-top: 8px; }
.steps { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.step { display: flex; align-items: center; gap: 8px; min-height: 24px; font: 12px/1.3 ${MONO}; color: var(--os-muted); min-width: 0; }
.step > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.step.write { color: var(--os-ink); }
.step svg { flex: 0 0 auto; }
/* What the run does now, in one line: the spinner takes the place of the activity line's icon, at the same size. */
.sfold.now > .spin { width: 10px; height: 10px; border-width: 1.5px; flex: 0 0 auto; margin: 0 2px; }
/* A look at the page: its line, then a row of small thumbnails under it (lightbox.ts opens one) */
.step.look { flex-wrap: wrap; row-gap: 6px; }
.step.look > span { flex: 1 1 0; }
.shots { flex: 1 0 100%; display: flex; gap: 6px; padding-left: 22px; overflow-x: auto; }
.shot { flex: 0 0 auto; display: block; padding: 0; border: 1px solid var(--os-line); border-radius: 6px; background: var(--os-soft);
  overflow: hidden; cursor: zoom-in; }
.shot img { display: block; height: 44px; width: auto; max-width: 120px; object-fit: cover; }
.shot:hover { border-color: var(--os-muted); }
.shot:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
/* The full view of a look's picture, over the page */
.lightbox { position: fixed; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center; padding: 24px;
  background: rgba(10,10,12,.72); pointer-events: auto; animation: os-in ${MOTION.step}ms ${EASE}; }
.lightbox figure { display: flex; flex-direction: column; gap: 8px; max-width: 100%; max-height: 100%; margin: 0; }
.lightbox img { display: block; max-width: min(1600px, calc(100vw - 48px)); max-height: calc(100vh - 96px); width: auto; height: auto;
  object-fit: contain; border-radius: 6px; background: var(--os-surface); box-shadow: var(--os-shadow); }
.lightbox figcaption { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 8px; background: var(--os-panel);
  color: var(--os-ink); font-size: 12.5px; border: 1px solid var(--os-line); }
.lightbox .grow { flex: 1 1 auto; }
.lbstep { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0;
  border-radius: 6px; background: transparent; color: var(--os-ink); cursor: pointer; }
.lbstep:hover { background: var(--os-hover); }
.lbstep:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
.reply { margin: 0; font-size: 13.5px; line-height: 21px; color: var(--os-ink); overflow-wrap: anywhere; }
.reply p { margin: 0 0 8px; white-space: pre-wrap; }
.reply p:last-child { margin-bottom: 0; }
.reply code { font: 12px/1 ${MONO}; padding: 2px 4px; border-radius: 4px; background: var(--os-seg); }
.reply pre { margin: 0 0 8px; padding: 10px; border-radius: 8px; background: var(--os-soft); border: 1px solid var(--os-line);
  font: 11.5px/17px ${MONO}; white-space: pre-wrap; overflow-wrap: anywhere; }
.reply pre code { padding: 0; background: none; font: inherit; }
.status { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--os-muted); }
.status .qdot { width: 8px; height: 8px; border-radius: 50%; border: 1.5px dashed var(--os-mark); }
.status .square { width: 10px; height: 10px; border-radius: 2px; background: var(--os-muted); }
.system { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--os-muted); }
.system.error { color: var(--os-del); }
/* The caret takes no room on its line, so no line wraps for it and none moves when it goes. */
.caret { display: inline-block; width: 7px; height: 14px; margin: 0 -9px 0 2px; vertical-align: -2px; background: var(--os-accent); }
.spin { display: inline-block; width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--os-line); border-top-color: var(--os-accent);
  animation: os-rot .7s linear infinite; }
.in { animation: os-in ${MOTION.step}ms ${EASE}; }

/* Changes */
.view { display: flex; flex-direction: column; gap: 16px; }
.group { display: flex; flex-direction: column; gap: 6px; }
.group h3 { margin: 0; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--os-muted); }
.card { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 8px; background: var(--os-surface);
  border: 1px solid var(--os-line); min-width: 0; }
.row { display: flex; flex-direction: column; gap: 6px; width: 100%; padding: 0; border: 0; background: none; text-align: left; cursor: pointer; color: inherit; }
.line { display: flex; align-items: center; gap: 8px; min-width: 0; }
.line .grow { flex-grow: 1; }
.fname { font: 500 12.5px/1.3 ${MONO}; color: var(--os-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fdir { font: 12px/1.3 ${MONO}; color: var(--os-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.new { font-size: 11px; font-weight: 600; color: var(--os-add); }
.add { font: 12px/1 ${MONO}; color: var(--os-add); }
.del { font: 12px/1 ${MONO}; color: var(--os-del); }
.meta { font-size: 12px; color: var(--os-muted); }
.diff { margin: 0; max-height: 220px; overflow: auto; padding: 8px 0; border-radius: 8px; background: var(--os-soft); border: 1px solid var(--os-line);
  font: 11.5px/17px ${MONO}; color: var(--os-ink); }
.diff span { display: block; padding: 0 10px; white-space: pre; }
.diff .plus { color: var(--os-add); }
.diff .minus { color: var(--os-del); }
.diff .hunk { color: var(--os-muted); }
.note-no { flex: 0 0 22px; display: inline-flex; align-items: center; justify-content: center; height: 22px; border-radius: 11px 11px 11px 3px;
  background: var(--os-bubble); color: var(--os-on-bubble); font-size: 11px; font-weight: 700; }
.comment { display: flex; gap: 10px; }
.comment .text { font-size: 13px; line-height: 19px; overflow-wrap: anywhere; }
.comment .where { font: 11.5px/1.3 ${MONO}; color: var(--os-muted); overflow-wrap: anywhere; }
.comment.resolved .text { text-decoration: line-through; color: var(--os-muted); }
.actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }

/* Export */
.picks { display: flex; flex-direction: column; gap: 6px; }
.check { display: flex; align-items: flex-start; gap: 8px; font-size: 12.5px; line-height: 18px; cursor: pointer; min-width: 0; }
.check input { margin: 2px 0 0; accent-color: var(--os-accent); }
.check span { overflow-wrap: anywhere; }
.prompt { margin: 0; max-height: 210px; overflow: auto; padding: 12px; border-radius: 8px; background: var(--os-soft); border: 1px solid var(--os-line);
  color: var(--os-ink); font: 11.5px/17px ${MONO}; white-space: pre-wrap; overflow-wrap: anywhere; }
.buttons { display: flex; gap: 8px; }
.buttons .grow { flex-grow: 1; }
/* Export is as tall as the body, and the prompt shrinks to the room that is left, so the buttons stay in view. */
.panel > .body > .view.export { flex: 1 1 0; min-height: 0; }
.view.export > * { flex: 0 0 auto; }
.view.export > .prompt { flex: 0 1 auto; min-height: 56px; max-height: none; }
/* A panel too short for even that: the buttons stick to the bottom of the body, over the rest. */
.view.export > .buttons { position: sticky; bottom: 0; z-index: 1; background: var(--os-panel); }

/* A newer ask's shown take holds a file of this take (the take bar). */
.covered { display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 140px; padding: 0 4px; font-size: 11.5px;
  font-weight: 500; color: var(--os-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: help; }
.covered svg { flex: 0 0 auto; }
/* The quiet panel: the header's icons and title, and the row over Changes and Export */
.head .ib[aria-pressed="true"] { color: var(--os-accent-text); }
.head .ib { width: 30px; height: 30px; }
.hback { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 2px; height: 30px; padding: 0 8px 0 2px; border: 0; border-radius: 7px;
  background: none; color: var(--os-muted); font: 500 12.5px/1 ${SANS}; cursor: pointer; }
.hback:hover { background: var(--os-hover); color: var(--os-ink); }
.hback:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
.htitle { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 0 1 auto; padding-left: 4px; }
.htitle h2 { margin: 0; font: 650 13.5px/1.2 ${SANS}; color: var(--os-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hsum { font-size: 11.5px; line-height: 1.2; color: var(--os-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vhead { display: flex; align-items: center; gap: 4px; padding: 6px 14px 6px 6px; border-bottom: 1px solid var(--os-line); }
.vhead h2 { margin: 0; font: 600 13px/1 ${SANS}; color: var(--os-ink); }

/* The list of asks: one row per ask, newest first. */
.asks { display: flex; flex-direction: column; gap: 2px; margin: 0 -6px; padding: 0; list-style: none; }
.arow { position: relative; display: flex; align-items: flex-start; border-radius: 9px; }
.arow:hover { background: var(--os-hover); }
.aopen { display: flex; flex-direction: column; gap: 3px; flex: 1 1 auto; min-width: 0; padding: 9px 10px; border: 0; border-radius: 9px;
  background: none; color: inherit; text-align: left; cursor: pointer; font: inherit; }
.aopen:focus-visible { outline: 2px solid var(--os-accent); outline-offset: -2px; }
.aline { display: flex; align-items: center; gap: 8px; min-width: 0; }
.atitle { font: 600 13px/1.3 ${SANS}; color: var(--os-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.anews { flex: 0 0 auto; width: 7px; height: 7px; border-radius: 50%; background: var(--os-mark); }
.astate { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; flex: 0 1 auto; min-width: 0; font-size: 11.5px;
  color: var(--os-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.astate > span:last-child { overflow: hidden; text-overflow: ellipsis; }
.astate.working { color: var(--os-mark); }
.astate.ready { color: var(--os-accent-text); }
.astate .spin { width: 10px; height: 10px; border-width: 1.5px; flex: 0 0 auto; }
.afirst { font-size: 12.5px; line-height: 1.35; color: var(--os-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.acancel { flex: 0 0 auto; margin: 10px 10px 0 0; }

/* The composer, version A "Pill": a round box with the text and icon buttons. The buttons show only the icon, with no
   fill in any state. One outline (four 1 px drop shadows) wraps the box and the quick chat's tab as one shape. In the panel the
   chips sit inside the box. In the quick chat (quick.ts), two or more elements or a chosen comment ride on a tab that docks to
   the element's frame; its corners curve inward into the box. */
.composer { padding: 10px 12px 12px; border-top: 1px solid var(--os-line); background: var(--os-panel); }
.pill { --ol: color-mix(in srgb, var(--os-ink) 20%, transparent); --sh: rgba(17,18,20,.10); position: relative; display: flex;
  flex-direction: column; align-items: flex-start;
  filter: drop-shadow(1px 0 0 var(--ol)) drop-shadow(-1px 0 0 var(--ol)) drop-shadow(0 1px 0 var(--ol)) drop-shadow(0 -1px 0 var(--ol))
    drop-shadow(0 6px 14px var(--sh)); }
:host([data-scheme="dark"]) .pill { --ol: color-mix(in srgb, var(--os-ink) 22%, transparent); --sh: rgba(0,0,0,.45); }
.pill:focus-within, :host([data-scheme="dark"]) .pill:focus-within { --ol: var(--os-mark); }
.pbox { align-self: stretch; display: flex; flex-direction: column; gap: 4px; min-height: 44px; padding: 6px 6px 6px 16px; border-radius: 22px;
  background: var(--os-surface); }
.pbox > .chips { padding: 4px 10px 0 0; }
.prow { display: flex; align-items: flex-end; gap: 2px; min-width: 0; }
.prow .field { display: flex; flex: 1 1 auto; align-self: center; min-width: 0; }
.pill textarea { display: block; width: 100%; min-height: 32px; max-height: 120px; padding: 6px 0; border: 0; outline: none; resize: none;
  background: transparent; color: var(--os-ink); font: 400 14px/20px ${SANS}; overflow-y: auto; scrollbar-width: thin; }
.pill textarea::placeholder { color: var(--os-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pill textarea:focus-visible { outline: none; }
.tools { display: flex; align-items: center; flex: 0 0 auto; }
.ib { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0;
  border-radius: 8px; background: none; color: var(--os-muted); cursor: pointer; flex: 0 0 auto;
  transition: color .12s ${EASE}, opacity .12s ${EASE}, transform ${MOTION.press}ms ${EASE}; }
.ib:hover { color: var(--os-ink); }
.ib:active { transform: scale(.9); }
.ib:focus-visible { outline: 2px solid var(--os-accent); outline-offset: -1px; color: var(--os-ink); }
.ib[aria-disabled="true"] { color: var(--os-muted); opacity: .45; cursor: default; transform: none; }
.ib.go { color: var(--os-accent-text); }
.ib.go:hover, .ib.go:focus-visible { color: color-mix(in srgb, var(--os-accent-text) 72%, var(--os-ink)); }
.ib.go[aria-disabled="true"] { color: var(--os-muted); opacity: .55; }
.ib.stop { color: var(--os-ink); }
.ib .tbadge { position: absolute; top: 1px; right: -3px; min-width: 20px; height: 16px; padding: 0 3px; border-radius: 8px; background: var(--os-seg);
  color: var(--os-muted); font: 700 10.5px/16px ${SANS}; text-align: center; box-shadow: 0 0 0 2px var(--os-surface); pointer-events: none; }
.ib.takes[data-n="2"] .tbadge, .ib.takes[data-n="3"] .tbadge { background: var(--os-accent); color: var(--os-on-accent); }
.ib.takes.bump .tbadge { animation: os-bump 220ms ${EASE}; }
/* The panel's composer has room: the chips, the text and a toolbar in three rows. Takes and Pin as comment show a
   short label next to the icon, and the count of takes sits in the row, not on the icon's corner. */
.pbox.roomy { gap: 2px; padding: 8px 8px 6px 14px; border-radius: 18px; }
.pbox.roomy > .chips { padding: 2px 6px 4px 0; }
.pbox.roomy > .prow { padding-right: 6px; }
.ptools { display: flex; align-items: center; gap: 2px; margin-left: -8px; min-width: 0; }
.ptools > .grow { flex: 1 1 auto; }
.ib.labelled { width: auto; gap: 5px; padding: 0 8px; font: 500 12px/1 ${SANS}; }
.ib.labelled .tbadge { position: static; min-width: 0; height: auto; padding: 1px 5px; box-shadow: none; font-size: 11px; line-height: 14px; }
.pill .chip.rchip, .pill .chip.ochip { font: 500 11px/1 ${MONO}; }
.pill .chip.ochip { padding: 0 7px; }
.pill .chips { gap: 4px; }
.pill .chip { gap: 5px; padding: 0 2px 0 7px; border-radius: 6px; }
.pill .chip > svg { flex: 0 0 auto; opacity: .8; }
.pill .chip .x { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 0;
  border-radius: 4px; background: none; color: inherit; opacity: .65; cursor: pointer; }
.pill .chip .x:hover { opacity: 1; }
.pill .chip .x:focus-visible { opacity: 1; outline: 2px solid var(--os-accent); outline-offset: 0; }
/* The tab: white, out of the box's top edge, at --tab-x from the card's left edge (quick.ts, TAB_INSET at least) */
.ptab { position: relative; margin-left: var(--tab-x, 30px); max-width: calc(100% - var(--tab-x, 30px) - 30px); padding: 5px 5px 3px;
  border-radius: 10px 10px 0 0; background: var(--os-surface); }
.ptab::before, .ptab::after { content: ""; position: absolute; bottom: 0; width: 10px; height: 10px; }
.ptab::before { right: 100%; background: radial-gradient(circle at 0 0, transparent 10px, var(--os-surface) 10.5px); }
.ptab::after { left: 100%; background: radial-gradient(circle at 100% 0, transparent 10px, var(--os-surface) 10.5px); }

/* The quick chat (quick.ts): the composer in a card beside the selected element. Only the box, the tab and the link take the pointer. */
.qnear { display: flex; align-items: center; gap: 8px; margin: 6px 0 0 14px; font-size: 12px; color: var(--os-muted); pointer-events: auto; }
.quick[data-side="above"] .qnear { margin: 0 0 6px 14px; }
.quick { position: fixed; pointer-events: none; }
.quick .composer { padding: 0; border: 0; background: none; }
.quick .pbox, .quick .ptab { pointer-events: auto; }
.quick { display: flex; flex-direction: column; }
.quick[data-side="above"] { flex-direction: column-reverse; }
.quick.opening { animation: os-dock-down ${MOTION.step}ms ${EASE}; }
.quick[data-side="above"].opening { animation-name: os-dock-up; }
/* Above the element, the tab sits on the box's bottom edge and touches the frame's top edge. */
.quick[data-side="above"] .pill { flex-direction: column-reverse; }
.quick[data-side="above"] .ptab { padding: 3px 5px 5px; border-radius: 0 0 10px 10px; }
.quick[data-side="above"] .ptab::before, .quick[data-side="above"] .ptab::after { top: 0; bottom: auto; }
.quick[data-side="above"] .ptab::before { background: radial-gradient(circle at 0 100%, transparent 10px, var(--os-surface) 10.5px); }
.quick[data-side="above"] .ptab::after { background: radial-gradient(circle at 100% 100%, transparent 10px, var(--os-surface) 10.5px); }

/* The tooltip of the composer's icon buttons (tooltip.ts): the label, the keys, and a line with more words */
.icontip { position: fixed; z-index: 4; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; max-width: 260px; padding: 6px 8px;
  border-radius: 7px; background: var(--os-bubble); color: var(--os-on-bubble); font: 500 12.5px/1.3 ${SANS}; box-shadow: var(--os-shadow-md);
  pointer-events: none; animation: os-in ${MOTION.tip}ms ${EASE}; }
.icontip .tl { margin-right: 2px; }
.icontip kbd { min-width: 18px; height: 18px; padding: 0 4px; border: 0; border-radius: 4px; background: rgba(255,255,255,.14); color: inherit;
  font: 600 11.5px/1 ${SANS}; }
.icontip .tm { flex-basis: 100%; color: color-mix(in srgb, var(--os-on-bubble) 72%, transparent); font-weight: 400; }
@keyframes os-bump { 50% { transform: scale(1.25); } }
@keyframes os-dock-down { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
@keyframes os-dock-up { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }

/* Menus and toasts */
.menu { position: fixed; z-index: 3; width: 220px; padding: 6px; border-radius: 10px; background: var(--os-panel); border: 1px solid var(--os-line);
  box-shadow: var(--os-shadow); pointer-events: auto; animation: os-pop 140ms ${EASE}; }
.menu button { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; min-height: 34px; padding: 0 10px;
  border: 0; border-radius: 6px; background: transparent; color: var(--os-ink); font: 500 13px/1 ${SANS}; cursor: pointer; text-align: left; }
.menu button:hover, .menu button[aria-checked="true"] { background: var(--os-hover); }
.menu button span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.menu .on { color: var(--os-accent-text); flex: 0 0 auto; }
.menu .hint { padding: 6px 10px 2px; font-size: 11px; color: var(--os-muted); }
/* The toast while the icon is hidden: at the bottom centre, or the top centre when the panel's anchor is the bottom
   centre. With the icon, the toast is the dock's pill. */
[data-toast] > .toast { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); display: flex; align-items: center; gap: 14px;
  max-width: calc(100vw - 32px); padding: 10px 10px 10px 16px; border-radius: 10px; background: var(--os-panel); border: 1px solid var(--os-line);
  color: var(--os-ink); font-size: 13px; box-shadow: var(--os-shadow); pointer-events: auto; animation: os-toast 200ms ${EASE}; }
[data-toast="top"] > .toast { top: 28px; bottom: auto; }
[data-toast] > .toast.plain { padding-right: 16px; }
.toast .btn { min-height: 30px; color: var(--os-accent-text); }

/* The overlay's scroll areas keep the wheel: at their end, the page behind them does not scroll. On an axis
   where an area has nothing to scroll, its own style lets the wheel through to the page (wheel.ts). */
${SCROLL_AREAS} { overscroll-behavior: contain; }

/* Page space (space.ts): a clip box at the document's top-left corner, the size of the document, so the
   window scroll moves what is in it on the compositor. In it, an origin box the size of the viewport, at the
   viewport's place: the drawings in it keep viewport pixels. A drawing of an element that stays put is fixed. */
.pagespace { position: absolute; left: 0; top: 0; z-index: 0; overflow: clip; pointer-events: none; }
.pagespace > [data-origin] { position: absolute; }
.pagespace > [data-origin] > * { position: absolute; }
/* A lane copies a sticky container of the app (space.ts): the browser sticks its sticky box in the same frame. */
.lane > .stick { position: sticky; }
.stick > [data-origin], .stick > [data-origin] > * { position: absolute; }

/* The page layer: everything drawn over the app */
.page { pointer-events: none; }
/* A drawing that hides while its element is out of view or being replaced keeps its box and goes invisible.
   Shown again, it does not play its entrance again. */
.page > [hidden] { visibility: hidden; }
.page > .box[hidden], .page > .menu[hidden] { display: block !important; }
.page > .cpin[hidden], .page > .altlabel[hidden], .page > .flabel[hidden] { display: inline-flex !important; }
.page > .popover[hidden] { display: flex !important; }
.box { position: fixed; pointer-events: none; border-radius: 8px; }
.hover { background: var(--os-mark-tint); box-shadow: inset 0 0 0 2px var(--os-mark); }
/* Moving to the next element, the hover box glides there and resizes. Only then: a scroll moves it at once. */
.hover.glide { transition: left ${MOTION.hover}ms ${EASE}, top ${MOTION.hover}ms ${EASE}, width ${MOTION.hover}ms ${EASE}, height ${MOTION.hover}ms ${EASE}; }
/* While the page scrolls, it jumps: a glide would trail behind the page. */
.page.scrolling .hover.glide { transition: none; }
.tag { position: absolute; left: 0; bottom: calc(100% + 6px); padding: 6px 8px; border-radius: 5px; background: var(--os-panel);
  border: 1px solid var(--os-mark); color: var(--os-ink); font: 500 11px/1 ${MONO}; white-space: nowrap;
  display: inline-flex; align-items: center; }
.tag .walk { display: inline-flex; gap: 2px; margin-left: 8px; }
.tag kbd { min-width: 15px; height: 15px; padding: 0 3px; border-radius: 4px; border-bottom-width: 1px; color: var(--os-muted); font: 600 10px/1 ${SANS}; }
.pinned { box-shadow: inset 0 0 0 2px var(--os-mark); animation: os-fade 100ms ${EASE}; }
.pinno { position: absolute; top: -11px; left: -11px; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px;
  border-radius: 50%; background: var(--os-mark); color: var(--os-on-mark); font: 700 11px/1 ${SANS}; }
.flash { animation: os-flash ${MOTION.flash}ms ${EASE} forwards; }
.flash .updated { position: absolute; left: 0; bottom: calc(100% + 4px); padding: 4px 6px; border-radius: 5px; background: var(--os-mark);
  color: var(--os-on-mark); font: 600 11px/1 ${MONO}; white-space: nowrap; }
.swap { backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px); animation: os-swap ${MOTION.swap}ms ${EASE} forwards; }
.alt { border: 1.5px dashed var(--os-mark); animation: os-fade ${MOTION.alt}ms ${EASE}; }
.altlabel { position: fixed; display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border-radius: 5px; border: 0;
  background: var(--os-mark); color: var(--os-on-mark); font: 600 11px/1 ${MONO}; cursor: pointer; pointer-events: auto; white-space: nowrap;
  animation: os-in ${MOTION.alt}ms ${EASE}; }
.cpin { position: fixed; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0;
  border-radius: 12px 12px 12px 3px; background: var(--os-panel); border: 1px solid var(--os-line); color: var(--os-ink); font: 700 11px/1 ${SANS};
  box-shadow: var(--os-shadow-sm); cursor: pointer; pointer-events: auto; }
.cpin.on { background: var(--os-mark); border-color: var(--os-mark); color: var(--os-on-mark); }
.popover { position: fixed; width: 260px; padding: 12px; border-radius: 10px; background: var(--os-panel); border: 1px solid var(--os-line);
  box-shadow: var(--os-shadow); pointer-events: auto; display: flex; flex-direction: column; gap: 8px; animation: os-pop 140ms ${EASE}; }
/* The frame of a run (frames.ts). Settings › Frame outline picks its look, and the layer names it in data-outline.
   Corners: four sharp brackets in the mark colour (corners.ts), so the change inside reads clean. Line: a moving dashed
   border while it works, a still outline after it, FRAME_LINE wide, inside the box; its top-left corner is square for
   the label's tab. None: no outline. */
.frame { border-radius: 0 4px 4px 4px; }
.frame.fresh { animation: os-fade ${MOTION.alt}ms ${EASE}; }
.page[data-outline="line"] .frame.working {
  background:
    linear-gradient(90deg, var(--os-mark) 60%, transparent 0) 0 0 / 10px ${FRAME_LINE}px repeat-x,
    linear-gradient(90deg, var(--os-mark) 60%, transparent 0) 0 100% / 10px ${FRAME_LINE}px repeat-x,
    linear-gradient(0deg, var(--os-mark) 60%, transparent 0) 0 0 / ${FRAME_LINE}px 10px repeat-y,
    linear-gradient(0deg, var(--os-mark) 60%, transparent 0) 100% 0 / ${FRAME_LINE}px 10px repeat-y;
  animation: os-ants ${MOTION.ants}ms linear infinite; }
.page[data-outline="line"] .frame.done { box-shadow: inset 0 0 0 ${FRAME_LINE}px var(--os-mark); }
/* An ask that waits in the queue: a still, faint dashed border, and a tag with × to cancel. */
.page[data-outline="line"] .frame.queued { border: ${FRAME_LINE}px dashed color-mix(in srgb, var(--os-mark) 55%, transparent); }
/* The corner brackets, with square ends and joins like the logo's. The layer sets each path and dash. */
.fcorners { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; fill: none;
  stroke: var(--os-mark); stroke-width: ${FRAME_LINE}px; stroke-linecap: square; stroke-linejoin: miter; }
.fcorners[hidden], .page:not([data-outline="corners"]) .fcorners { display: none; }
/* An ask that waits in the queue: the same corners, faint and still. */
.frame.queued .fcorners { opacity: .55; }
/* The frame's edges take a click: it selects the ask. The inside of the frame stays the app's. */
.fedge { position: absolute; pointer-events: auto; cursor: pointer; }
.fedge.top { left: 0; right: 0; top: 0; height: 4px; }
.fedge.bottom { left: 0; right: 0; bottom: 0; height: 4px; }
.fedge.left { top: 0; bottom: 0; left: 0; width: 4px; }
.fedge.right { top: 0; bottom: 0; right: 0; width: 4px; }
/* A write inside a frame: the frame glows once, with no tint over the change. */
.framepulse { border-radius: 4px; box-shadow: 0 0 0 1.5px var(--os-mark), 0 0 14px 2px var(--os-mark-tint);
  animation: os-framepulse ${MOTION.flash}ms ${EASE} forwards; }
@keyframes os-framepulse { from { opacity: 1; } to { opacity: 0; } }
/* The label of an ask's frame: a tab of the mark colour on the outline's top-left corner, so the frame and the label
   read as one shape (frames.ts, labelSpot). Above the line, its top corners are round; inside the outline's corner,
   when there is no room above, only its bottom-right corner. While a run works, a white tab with a border of the mark
   colour and a spinner; while its run waits, a dashed border. A white dot says there is news. */
.flabel { position: fixed; display: inline-flex; align-items: center; gap: 5px; height: 20px; max-width: 260px; padding: 0 8px;
  border-radius: 6px 6px 0 0; border: ${FRAME_LINE}px solid var(--os-mark); background: var(--os-mark); color: #fff; font: 600 11px/1 ${SANS};
  white-space: nowrap; cursor: pointer; pointer-events: auto; animation: os-fade ${MOTION.alt}ms ${EASE}; }
.flabel[data-side="inside"] { border-radius: 0 0 6px 0; }
.flabel .fltext { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.flabel[data-state="working"], .flabel[data-state="queued"] { background: #fff; color: #17181a; }
.flabel[data-state="queued"] { border-style: dashed; border-color: color-mix(in srgb, var(--os-mark) 55%, transparent); }
.flabel .spin { width: 9px; height: 9px; border-width: 1.5px; flex: 0 0 auto; }
.flabel .fnews { flex: 0 0 auto; width: 6px; height: 6px; border-radius: 50%; background: #fff; }
.flabel[data-state="working"] .fnews, .flabel[data-state="queued"] .fnews { background: var(--os-mark); }
.flabel[aria-expanded="true"] { box-shadow: 0 0 0 2px var(--os-mark-tint), var(--os-shadow-sm); }
.flabel:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 2px; }
/* Frame labels On hover: a label is away until the pointer is on its frame or the ask's chat is open. It keeps its
   place and takes no clicks. The keyboard focus shows it. Shown again, it fades in. */
.flabel[data-away]:not(:focus-visible) { opacity: 0; pointer-events: none; animation-name: none; }
/* The label's take, such as "1 · v2": after the title, in the mono font. */
.flabel .fltake { flex: 0 0 auto; font: 500 10px/1 ${MONO}; opacity: .75; }
/* The chat's header: the time of the run that works, or the queue's place and Cancel, next to the ask's title. */
.hwhen { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 8px; padding-left: 2px; }
.htime { color: var(--os-muted); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.htime.mono { font: 500 12px/1 ${MONO}; }
/* The take bar (takebar.ts): one row under the chat's header. Original, the takes as tabs, the empty space, the
   version, a divider, then ✕ Skip and ✓ Keep. Icons only; the names are in the tooltips. */
.tbar { display: flex; align-items: center; gap: 4px; min-height: 46px; padding: 0 10px; background: var(--os-soft);
  border-bottom: 1px solid var(--os-line); }
.tbar[aria-busy], .tbar[aria-busy] button { cursor: progress; }
.tbar .tgrow { flex: 1 1 auto; }
.tbar .tsep { flex: 0 0 auto; width: 1px; height: 18px; margin: 0 4px; background: var(--os-line); }
.tbar .again { min-height: 26px; padding: 0 8px; font-size: 12px; }
/* ✕ Skip and ✓ Keep: plain icons with no background in any state. Hover and focus change the colour.
   While they cannot act, they are dim. */
.fib { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0;
  border: 0; border-radius: 7px; background: none; color: var(--os-muted); cursor: pointer; transition: color .12s ${EASE}; }
.fib.keep { color: var(--os-add); }
.fib:hover, .fib:focus-visible { color: var(--os-mark); }
.fib[aria-disabled="true"] { color: var(--os-muted); opacity: .45; cursor: default; }
.fib:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
.tib { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; border: 0;
  border-radius: 7px; background: none; color: var(--os-muted); cursor: pointer; }
.tib:hover { color: var(--os-ink); background: var(--os-hover); }
.tib[aria-pressed="true"] { color: var(--os-mark); }
.tib[aria-disabled="true"] { opacity: .45; cursor: default; background: none; }
.tib:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
/* The takes as tabs: one grey rounded box; the take the ask shows is a raised tab. */
.ttabs { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 8px; background: var(--os-seg); }
.ttab { position: relative; display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 24px; padding: 0 9px;
  border: 0; border-radius: 6px; background: transparent; color: var(--os-muted); font: 500 12px/1 ${SANS}; cursor: pointer; }
.ttab:hover { color: var(--os-ink); }
.ttab[aria-pressed="true"] { background: var(--os-surface); color: var(--os-ink); font-weight: 600; box-shadow: var(--os-shadow-sm); }
:host([data-scheme="dark"]) .ttab[aria-pressed="true"] { background: color-mix(in srgb, var(--os-ink) 14%, var(--os-seg)); box-shadow: none; }
.ttab.chosen { color: var(--os-ink); box-shadow: inset 0 0 0 1px var(--os-line); }
.ttab.wait { opacity: .6; cursor: default; }
.ttab.writing { color: var(--os-mark); cursor: default; }
.ttab.gone { text-decoration: line-through; opacity: .5; cursor: default; }
.ttab.stale { opacity: .6; }
.ttab:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
/* The version: only "v3" and a chevron. */
.tver { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 2px; height: 28px; padding: 0 4px; border: 0; border-radius: 6px;
  background: none; color: var(--os-ink); font: 600 12px/1 ${MONO}; cursor: pointer; }
.tver svg { color: var(--os-muted); }
.tver:hover svg, .tver[aria-expanded="true"] svg { color: var(--os-ink); }
.tver:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
/* The list of versions, under the take bar. */
.tvlist { display: flex; flex-direction: column; gap: 1px; padding: 4px; border-bottom: 1px solid var(--os-line); background: var(--os-soft); }
.tvitem { display: grid; grid-template-columns: 28px minmax(0, 1fr) 16px; align-items: start; gap: 6px; padding: 6px 8px; border-radius: 7px;
  cursor: pointer; }
.tvitem:hover, .tvitem:focus-visible { background: var(--os-hover); outline: none; }
.tvitem[aria-disabled="true"] { opacity: .55; cursor: default; }
.tvno { font: 600 12px/18px ${MONO}; color: var(--os-muted); }
.tvtext { display: flex; flex-direction: column; min-width: 0; }
.tvtitle { font: 600 13px/18px ${SANS}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tvmade { font-size: 12px; line-height: 16px; color: var(--os-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tvitem svg { margin-top: 3px; color: var(--os-mark); }
/* A take message (takemsg.ts): a bordered card in the run's turn. The number in a badge when the ask has two takes or
   more, the title, and the state: a Show button with the version, "Being written" or "Waits its turn". The take that
   shows has no state: its orange edge and filled badge say it. */
.tmsg { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--os-line);
  background: var(--os-surface); font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
.tmsg.on { padding: 11px 12px 12px; border: 1.5px solid var(--os-mark); }
.tmsg.wait { border-style: dashed; border-color: color-mix(in srgb, var(--os-ink) 20%, transparent); background: transparent;
  color: var(--os-muted); }
.tmhead { display: flex; align-items: center; gap: 9px; min-width: 0; }
.tmno { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 6px;
  background: var(--os-seg); font: 600 11px/1 ${SANS}; }
.tmsg.on .tmno { background: var(--os-accent); color: var(--os-on-accent); font-weight: 700; }
.tmsg.wait .tmno { color: var(--os-muted); }
.tmtitle { flex: 1 1 auto; min-width: 0; margin: 0; padding: 0; border: 0; background: none; color: inherit; text-align: left;
  font: 600 13px/1.35 ${SANS}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tmsg.open .tmtitle { white-space: normal; }
.tmsg.wait .tmtitle { font-weight: 400; }
button.tmtitle { cursor: pointer; border-radius: 4px; }
button.tmtitle:hover { text-decoration: underline; text-decoration-color: var(--os-line); text-underline-offset: 3px; }
button.tmtitle:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 2px; }
.tmver { flex: 0 0 auto; font: 500 11px/1 ${MONO}; color: var(--os-muted); }
.tmbtn { flex: 0 0 auto; height: 26px; padding: 0 9px; border: 1px solid color-mix(in srgb, var(--os-ink) 20%, transparent);
  border-radius: 7px; background: transparent; color: var(--os-ink); font: 500 12px/1 ${SANS}; cursor: pointer; }
.tmbtn:hover { background: var(--os-hover); }
.tmbtn[aria-disabled="true"] { opacity: .5; cursor: default; }
.tmbtn:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
.tmstate { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--os-muted); white-space: nowrap; }
.tmstate.writing { color: var(--os-accent-text); }
.tmsum { margin: 0; font-size: 12px; line-height: 1.5; color: var(--os-muted); }
.tmsum.one { padding-left: 31px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* With one take, no badge: the title and its line start at the message's left edge. */
.tmsg.solo .tmsum.one { padding-left: 0; }
.tmpoints { margin: 0; padding-left: 16px; font-size: 12px; line-height: 1.55; color: color-mix(in srgb, var(--os-ink) 85%, var(--os-muted)); }
.tmpoints li { margin: 1px 0; }
.tmpoints li::marker { color: var(--os-mark); }
.tmpoints strong { font-weight: 650; color: var(--os-ink); }
/* The options of the take that shows: a choice as small buttons, a range as a slider with its value. */
.tmsg .opts { display: flex; flex-direction: column; gap: 10px; margin-top: 4px; padding-top: 10px; border-top: 1px solid var(--os-line); }
.tmsg h4 { margin: 0; font: 600 12px/1.3 ${SANS}; color: var(--os-muted); }
.tmsg .op { display: grid; grid-template-columns: 88px minmax(0, 1fr) auto; gap: 10px; align-items: center; font-size: 12.5px; }
.tmsg .op label, .tmsg .oplabel { overflow-wrap: anywhere; }
.tmsg .op output { min-width: 46px; font: 500 12px/1 ${MONO}; color: var(--os-muted); text-align: right; }
.tmsg .op output.moved { color: var(--os-mark); }
.tmsg input[type="range"] { width: 100%; margin: 0; accent-color: var(--os-mark); }
.tmsg .choices { grid-column: 2 / 4; display: flex; flex-wrap: wrap; gap: 4px; }
.tmsg .choices button { padding: 3px 9px; border: 1px solid var(--os-line); border-radius: 7px; background: transparent; color: var(--os-ink);
  font: 500 12px/1.4 ${SANS}; cursor: pointer; }
.tmsg .choices button[aria-pressed="true"] { border-color: var(--os-mark); background: var(--os-mark-tint); color: var(--os-mark); }
.tmsg .choices button:focus-visible, .tmsg input[type="range"]:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 1px; }
/* A refine turn: a chip over the person's message, such as "Refine · Take 1". */
.rchip { align-self: flex-end; margin-bottom: -5px; padding: 3px 7px; border-radius: 6px; background: var(--os-chip-bg);
  color: var(--os-chip-ink); font: 500 11px/1.3 ${MONO}; }
/* A run's steps in one line: while it works, what it does now, with a spinner; after it, its activity. A click opens the list. */
.sfold { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; max-width: 100%; padding: 0; border: 0;
  background: none; color: var(--os-muted); font: 12px/1.3 ${SANS}; text-align: left; cursor: pointer; }
.sfold > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sfold > svg { flex: 0 0 auto; }
.sfold > svg:last-child { width: 12px; height: 12px; transition: transform .14s ${EASE}; }
.sfold[aria-expanded="true"] > svg:last-child { transform: rotate(90deg); }
.sfold:hover { color: var(--os-ink); }
.sfold:focus-visible { outline: 2px solid var(--os-accent); outline-offset: 2px; border-radius: 4px; }
.step.fold { min-height: 24px; }
/* The chat panel's text, 1 px larger than the rules above give, so the chat reads easily. Only the panel: the
   page's labels, the quick chat, the menu and the toast keep their sizes. Where a rule sets a line height in pixels,
   it grows too; elsewhere the line height follows the size. The side-by-side panel is a .panel too. */
.panel { font-size: 14px; }
.panel .ask, .panel .comment .text { font-size: 14px; line-height: 20px; }
.panel .reply { font-size: 14.5px; line-height: 22px; }
.panel .reply code { font-size: 13px; }
.panel .reply pre, .panel .diff, .panel .prompt { font-size: 12.5px; line-height: 18px; }
.panel .empty, .panel .note { font-size: 14px; line-height: 21px; }
.panel .step, .panel .sfold, .panel .status, .panel .system, .panel .meta, .panel .fdir, .panel .add, .panel .del { font-size: 13px; }
.panel .fname, .panel .check, .panel .afirst { font-size: 13.5px; }
.panel .check { line-height: 19px; }
.panel .comment .where, .panel .astate, .panel .hsum, .panel .covered { font-size: 12.5px; }
.panel .group h3, .panel .new, .panel .note-no, .panel .rchip, .panel .chip-dark { font-size: 12px; }
.panel .htitle h2 { font-size: 14.5px; }
/* The header has five icons and the larger title: the icons sit closer, and the grip gives up room, so a short
   title, such as "New customer", and the run's time still fit at the panel's width. */
.panel .head { gap: 2px; }
.panel .head .hwhen { padding-left: 6px; }
.panel .head .grip { min-width: 12px; }
.panel .vhead h2, .panel .atitle { font-size: 14px; }
.panel .hback { font-size: 13.5px; }
.panel .htime { font-size: 13px; }
.panel .tbar .again, .panel .ttab, .panel .tver, .panel .tvno, .panel .tvmade { font-size: 13px; }
/* A tab is as wide pressed (bold) as not: no control of the take bar moves when the shown take changes. */
.panel .ttab { min-width: 28px; font-variant-numeric: tabular-nums; }
.panel .tvno, .panel .tvtitle { line-height: 19px; }
.panel .tvmade { line-height: 17px; }
.panel .tvtitle { font-size: 14px; }
.panel .tmsg, .panel .tmtitle { font-size: 14px; }
.panel .tmsum, .panel .tmpoints, .panel .tmstate, .panel .tmbtn, .panel .tmsg h4, .panel .tmsg .op output,
.panel .tmsg .choices button { font-size: 13px; }
.panel .tmsg .op { font-size: 13.5px; }
.panel .tmno, .panel .tmver { font-size: 12px; }
.panel .chip { font-size: 12.5px; }
.panel .ib.labelled { font-size: 13px; }
.panel .ib.labelled .tbadge, .panel .pill .chip.rchip, .panel .pill .chip.ochip { font-size: 12px; }
/* The question card (question.ts): asks before a stale take shows */
.question { position: fixed; display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: 10px; background: var(--os-panel);
  border: 1px solid var(--os-line); box-shadow: var(--os-shadow); color: var(--os-ink); pointer-events: auto; z-index: 1;
  animation: os-pop ${MOTION.step}ms ${EASE}; }
.question[data-side="below"] { animation-name: os-drop; }
.question .text { margin: 0; font-size: 13px; line-height: 19px; overflow-wrap: anywhere; }
.question .btn { min-height: 32px; }
.popover .text { font-size: 13px; line-height: 19px; overflow-wrap: anywhere; }
.popover .where { font: 11.5px/1.3 ${MONO}; color: var(--os-muted); overflow-wrap: anywhere; }

@keyframes os-dotpulse { 0% { opacity: .9; transform: scale(1); } 70%, 100% { opacity: 0; transform: scale(2.6); } }
@keyframes os-pop { from { opacity: 0; transform: translateY(10px) scale(.98); } to { opacity: 1; transform: none; } }
@keyframes os-drop { from { opacity: 0; transform: translateY(-10px) scale(.98); } to { opacity: 1; transform: none; } }
@keyframes os-tip { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@keyframes os-tip-down { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
@keyframes os-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@keyframes os-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes os-swap { from { opacity: 1; } to { opacity: 0; } }
@keyframes os-rot { to { transform: rotate(360deg); } }
@keyframes os-toast { from { opacity: 0; transform: translate(-50%, 8px); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes os-flash { 0% { background: var(--os-mark-tint); box-shadow: 0 0 0 0 var(--os-mark); }
  35% { box-shadow: 0 0 0 4px var(--os-mark); } 100% { background: transparent; box-shadow: 0 0 0 14px transparent; } }
@keyframes os-still { 0% { box-shadow: inset 0 0 0 2px var(--os-mark); } 100% { box-shadow: none; } }
@keyframes os-ants { to { background-position: 10px 0, -10px 100%, 0 -10px, 100% 10px; } }
@keyframes os-dotfade { 0%, 100% { opacity: 0; transform: scale(1.7); } 50% { opacity: .45; transform: scale(1.7); } }
`;

/**
 * The still fallbacks of reduced motion. They sit in their own style
 * element after `css`, and the overlay turns them on while reducedMotion()
 * is true: the person chose Reduced in Settings, or chose System and the
 * system asks for less motion. They win over `css` by their place
 * after it, as the media query did before.
 */
export const reducedCss = `
  .panel.opening, .in, .menu, [data-toast] > .toast, .pinned, .alt, .altlabel, .popover, .caret, .swap, .tip, .snaphint,
  .frame.fresh, .page[data-outline="line"] .frame.working, .flabel, .framepulse, .smenu.opening, .quick.opening,
  .question { animation: none; }
  .switch, .switch .knob, .hover.glide { transition: none; }
  /* No fade, but the menu button still stays a moment so the pointer can reach it. */
  .dockmore { transition: visibility 0s linear 400ms; }
  .swap { display: none; }
  /* While a run works, the logo's dot pulses with a soft ring that fades in and out and does not grow. */
  .dotpulse { animation: os-dotfade 2s ${EASE} infinite; }
  .flash { animation: os-still ${MOTION.stillFlash}ms steps(1) forwards; }
  .spin { animation-duration: 2s; }
  .btn, .tab, .seg button, .dock, .panel { transition: none; }
  .snapping { transition: none !important; }
  .btn:active, .dock:hover, .dock:active { transform: none; }
  /* The composer */
  .quick.opening, .quick[data-side="above"].opening, .ib.takes.bump .tbadge, .icontip { animation: none; }
  .ib { transition: none; }
  .ib:active { transform: none; }
  /* The take bar and the steps' fold line */
  .fib { transition: none; }
  .sfold > svg:last-child { transition: none; }
  /* The full view of a look's picture */
  .lightbox { animation: none; }
  /* The hover box while the page scrolls */
  .page.scrolling .hover.glide { transition: none; }
  /* The toast's pill fades in and out at its width (pill.ts). The dock keeps no transition while it shows. */
  .mover[data-pill] > .dock, .mover[data-pill] > .dockmore { transition: none; }
`;
