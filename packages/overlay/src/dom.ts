// Small DOM helpers. The overlay builds its UI with plain DOM calls. Text
// always goes in as text nodes, never as HTML. A render builds a new tree,
// and morph() makes the tree on the page look like it, so the nodes that
// stay keep their focus, selection, scroll and animations.

import type { MotionPref } from "@onsite/core";

export type Child = Node | string | number | null | undefined | false | Child[];

type Handler = (e: Event) => void;

export interface Props {
  class?: string;
  /** Event handlers by event name, such as `{ click: fn }`. */
  on?: Record<string, Handler>;
  /** Any other attribute. `false`, `null` and `undefined` leave it out; `true` sets it empty. */
  [attr: string]: string | number | boolean | null | undefined | Record<string, Handler>;
}

function append(el: Node, kids: Child[]) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.appendChild(typeof k === "string" || typeof k === "number" ? document.createTextNode(String(k)) : k);
  }
}

/**
 * The handlers that h() gave each element, by event name. An element that
 * a render keeps takes the handlers of its newer version (morph).
 */
const handlers = new WeakMap<EventTarget, Record<string, Handler>>();

/** The one listener that h() adds for each event name: it calls the element's handler of now. */
function dispatch(e: Event) {
  const t = e.currentTarget;
  if (t) handlers.get(t)?.[e.type]?.(e);
}

/** Makes an HTML element with attributes, handlers and children. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k === "on") {
      const on = v as Record<string, Handler>;
      handlers.set(el, on);
      for (const ev of Object.keys(on)) el.addEventListener(ev, dispatch);
    } else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, String(v));
  }
  append(el, kids);
  return el;
}

// ─── Update in place ───────────────────────────────────────────

/**
 * The classes that play an entrance. An element that a render keeps keeps
 * them, and a render never adds them to it: the entrance plays once, when
 * the element is new. The overlay takes them off when the entrance ends.
 */
export const ENTRANCE = ["in", "opening"] as const;

/**
 * The attributes that code sets after a render: an element's place and
 * size, its side, and whether it hides while its element is out of view.
 * When the newer version has none, the element keeps its own.
 */
const OWNED = new Set(["style", "data-side", "hidden"]);

/** The attribute that names an element among its siblings, so a render finds it again when the list changes. */
export const KEY = "data-key";

const firstClass = (el: Element) => (el.getAttribute("class") ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * True for an element. It checks the node type, not `instanceof`: in the
 * side-by-side page the panel's elements live in the studio's document, and
 * a browser may give an element that moved there the studio's prototypes.
 */
const isElement = (n: Node): n is Element => n.nodeType === Node.ELEMENT_NODE;

/**
 * True when a render can keep `old` and make it look like `next`: two text
 * nodes, or two elements with the same tag, the same key and the same first
 * class. The same node is always the same.
 */
export function same(old: Node, next: Node): boolean {
  if (old === next) return true;
  if (old.nodeType !== next.nodeType) return false;
  if (old.nodeType === Node.TEXT_NODE) return true;
  if (!isElement(old) || !isElement(next)) return false;
  return (
    old.tagName === next.tagName &&
    old.getAttribute(KEY) === next.getAttribute(KEY) &&
    firstClass(old) === firstClass(next)
  );
}

/** The elements that a person can focus or press. */
const CONTROL = "button, input, select, textarea, a[href], [tabindex]";

const named = (el: Element) => `${el.tagName.toLowerCase()}${firstClass(el) ? `.${firstClass(el)}` : ""}`;

/**
 * A check for tests: the sibling controls that a render can turn
 * into one another. Two siblings with the same tag and first class and no
 * key match each other (same). Then a render can keep the one that has
 * the focus and give it the other's job, such as Send that becomes Stop.
 * Only siblings that are a control or hold one count. Returns one line for
 * each such sibling after the first, such as "div.tools > button.ib".
 */
export function twins(root: Element): string[] {
  const out: string[] = [];
  for (const parent of [root, ...root.querySelectorAll("*")]) {
    const seen = new Set<string>();
    for (const el of parent.children) {
      if (el.hasAttribute(KEY) || !(el.matches(CONTROL) || el.querySelector(CONTROL))) continue;
      const id = named(el);
      if (seen.has(id)) out.push(`${named(parent)} > ${id}`);
      seen.add(id);
    }
  }
  return out;
}

/**
 * Makes a node on the page look like its newer version, and keeps the node.
 * Its text, attributes, children and h() handlers follow the newer version.
 * A node that stays keeps its focus, its text selection, its scroll and its
 * running animations. An element with `data-slot` keeps its children: code
 * puts them there. Call it only when `same(old, next)` is true.
 */
export function morph(old: Node, next: Node) {
  if (old === next) return;
  if (old.nodeType === Node.TEXT_NODE) {
    const was = old.nodeValue ?? "";
    const now = next.nodeValue ?? "";
    // Text that only grows takes the new piece at its end: a selection in it holds.
    if (now.length > was.length && now.startsWith(was)) (old as Text).appendData(now.slice(was.length));
    else if (was !== now) {
      // Other text changes only after the start that it keeps, such as a reply that loses its last space at the
      // run's end: a selection in that start holds.
      let kept = 0;
      while (kept < was.length && kept < now.length && was[kept] === now[kept]) kept++;
      (old as Text).replaceData(kept, was.length - kept, now.slice(kept));
    }
    return;
  }
  if (!isElement(old) || !isElement(next)) return;
  for (const { name } of [...old.attributes]) {
    if (!next.hasAttribute(name) && !OWNED.has(name) && name !== "class") old.removeAttribute(name);
  }
  for (const { name, value } of [...next.attributes]) {
    if (name !== "class" && old.getAttribute(name) !== value) old.setAttribute(name, value);
  }
  const kept = ENTRANCE.filter((c) => old.classList.contains(c));
  const want = [...next.classList]
    .filter((c) => !(ENTRANCE as readonly string[]).includes(c))
    .concat(kept)
    .join(" ");
  if ((old.getAttribute("class") ?? "") !== want) {
    if (want || next.hasAttribute("class")) old.setAttribute("class", want);
    else old.removeAttribute("class");
  }
  const on = handlers.get(next);
  if (on) {
    handlers.set(old, on);
    for (const ev of Object.keys(on)) old.addEventListener(ev, dispatch);
  } else handlers.delete(old);
  if (old.tagName === "INPUT" && next.tagName === "INPUT") {
    const [a, b] = [old as HTMLInputElement, next as HTMLInputElement];
    if (a.checked !== b.checked) a.checked = b.checked;
  }
  if (old.hasAttribute("data-slot")) return;
  morphChildren(old, [...next.childNodes]);
}

/**
 * Makes the children of `parent` look like `kids`, in order. A child that
 * matches (same) stays and is morphed; a new one goes in; the rest go. It
 * never moves a child that stays: a move would drop its focus, its scroll
 * and its animations. A child that it passes over to reach a match goes.
 */
export function morphChildren(parent: Node, kids: Node[]) {
  const old = [...parent.childNodes];
  let at = 0;
  for (const next of kids) {
    let j = at;
    while (j < old.length && !same(old[j]!, next)) j++;
    if (j === old.length) {
      parent.insertBefore(next, old[at] ?? null);
      continue;
    }
    for (let k = at; k < j; k++) old[k]!.parentNode?.removeChild(old[k]!);
    morph(old[j]!, next);
    at = j + 1;
  }
  for (let k = at; k < old.length; k++) old[k]!.parentNode?.removeChild(old[k]!);
}

/**
 * Keeps `old` when it matches `next` (same), and morphs it; else `next`
 * takes its place. Returns the element on the page. With no `old`, it
 * returns `next`, and the caller puts it on the page.
 */
export function patch<T extends Element>(old: T | null, next: T): T {
  if (!old) return next;
  if (same(old, next)) {
    morph(old, next);
    return old;
  }
  old.replaceWith(next);
  return next;
}

const svgCache = new Map<string, Element>();

/**
 * Makes an SVG element from one of the overlay's own constant icon strings.
 * Never pass text from the page, the server or the agent.
 */
export function svg(markup: string): SVGElement {
  let tpl = svgCache.get(markup);
  if (!tpl) {
    const t = document.createElement("template");
    t.innerHTML = markup.trim();
    tpl = t.content.firstElementChild ?? document.createElement("span");
    svgCache.set(markup, tpl);
  }
  return tpl.cloneNode(true) as SVGElement;
}

/** Sets a fixed box on one of the overlay's own elements. */
export function place(el: HTMLElement, r: { left: number; top: number; width: number; height: number }, pad = 0) {
  el.style.left = `${r.left - pad}px`;
  el.style.top = `${r.top - pad}px`;
  el.style.width = `${r.width + pad * 2}px`;
  el.style.height = `${r.height + pad * 2}px`;
}

/** Waits one animation frame. */
export const frame = () => new Promise<void>((ok) => requestAnimationFrame(() => ok()));
/** Waits ms milliseconds. */
export const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/** The person's Motion setting. The overlay sets it from the prefs. */
let motion: MotionPref = "system";

/** Sets the person's Motion setting: System, Full or Reduced. */
export function setMotion(m: MotionPref) {
  motion = m;
}

/**
 * True when the overlay moves less: the person chose Reduced in Settings,
 * or chose System (the default) and asked the system for less motion.
 */
export function reducedMotion(): boolean {
  if (motion === "reduce") return true;
  if (motion === "full") return false;
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** True on a Mac, where the Alt key is ⌥. */
export function isMac(): boolean {
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

/** The Alt key's name as the person's keyboard shows it. */
export function altKey(): string {
  return isMac() ? "⌥" : "Alt";
}

/** True when the element takes typed text, so a bare key press belongs to it. */
export function isTyping(el: Element | null): boolean {
  if (!el) return false;
  // By tag, not `instanceof`: a field of the side-by-side page comes from the studio's document.
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT")
    return !["button", "submit", "checkbox", "radio", "reset"].includes((el as HTMLInputElement).type);
  return (el as HTMLElement).isContentEditable === true;
}
