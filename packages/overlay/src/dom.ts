// Small DOM helpers. The overlay builds its UI with plain DOM calls. Text
// always goes in as text nodes, never as HTML.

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

/** Makes an HTML element with attributes, handlers and children. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k === "on") {
      for (const [ev, fn] of Object.entries(v as Record<string, Handler>)) el.addEventListener(ev, fn);
    } else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, String(v));
  }
  append(el, kids);
  return el;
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

/** True when the person asked the system for less motion. */
export function reducedMotion(): boolean {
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
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return !["button", "submit", "checkbox", "radio", "reset"].includes(el.type);
  return (el as HTMLElement).isContentEditable === true;
}
