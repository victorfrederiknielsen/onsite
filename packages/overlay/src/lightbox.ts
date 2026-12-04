// The full view of a look's picture: a click on a thumbnail in the thread
// opens it over the page, inside Onsite's shadow root. It shows one picture
// at a time, with its name, and moves between the pictures of that look.
//
// Keys: Escape closes. ← and → move between the pictures. Tab stays in
// the view. A click on the dim part around the picture closes it.

import type { LookShot } from "@onsite/core";
import { LOOK_FILES_PATH } from "@onsite/core";
import { h, svg } from "./dom.ts";
import { ICONS } from "./icons.ts";
import { shotName } from "./words.ts";

/** The URL of a look's picture, as the plugin serves it. */
export const shotUrl = (s: Pick<LookShot, "file">) => `${LOOK_FILES_PATH}${encodeURIComponent(s.file)}`;

export class Lightbox {
  /** Holds the view while it is open; empty otherwise. It lives across the overlay's renders. */
  readonly el: HTMLElement;
  private shots: LookShot[] = [];
  private at = 0;
  /** The control to focus again when the view closes. */
  private back: HTMLElement | null = null;

  constructor() {
    this.el = h("div", { "data-lightboxbox": "" });
  }

  get isOpen(): boolean {
    return this.shots.length > 0;
  }

  /** Opens the view on picture `at` of a look's pictures. */
  open(shots: readonly LookShot[], at: number, from?: HTMLElement | null) {
    if (shots.length === 0) return;
    this.shots = [...shots];
    this.at = Math.max(0, Math.min(at, shots.length - 1));
    this.back = from ?? null;
    this.draw();
    this.el.querySelector<HTMLElement>("[data-lightbox-close]")?.focus({ preventScroll: true });
  }

  close() {
    if (!this.isOpen) return;
    this.shots = [];
    this.el.replaceChildren();
    const back = this.back;
    this.back = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  }

  /** Moves to the next (1) or the previous (-1) picture, round the ends. */
  move(dir: 1 | -1) {
    if (this.shots.length < 2) return;
    this.at = (this.at + dir + this.shots.length) % this.shots.length;
    this.draw();
    this.el.querySelector<HTMLElement>(`[data-lightbox-step="${dir}"]`)?.focus({ preventScroll: true });
  }

  /** Takes a key while the view is open. Returns true when it used the key. */
  key(e: KeyboardEvent): boolean {
    if (!this.isOpen || e.type !== "keydown") return false;
    if (e.key === "Escape") {
      this.close();
      return true;
    }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      this.move(e.key === "ArrowRight" ? 1 : -1);
      return true;
    }
    if (e.key === "Tab") {
      // The focus stays in the view: it cycles through its buttons.
      const buttons = [...this.el.querySelectorAll<HTMLElement>("button")];
      const root = this.el.getRootNode() as ShadowRoot | Document;
      const i = buttons.indexOf(root.activeElement as HTMLElement);
      const next = buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length];
      next?.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  private draw() {
    const s = this.shots[this.at]!;
    const name = shotName(s.kind, s.file);
    const many = this.shots.length > 1;
    const step = (dir: 1 | -1) =>
      h(
        "button",
        {
          class: "lbstep",
          type: "button",
          "aria-label": dir === 1 ? "Next picture" : "Previous picture",
          "data-lightbox-step": String(dir),
          on: { click: () => this.move(dir) },
        },
        svg(dir === 1 ? ICONS.next : ICONS.back),
      );
    const view = h(
      "div",
      {
        class: "lightbox",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": `Picture of the page: ${name}`,
        "data-lightbox": "",
        on: {
          click: (e) => {
            if (e.target === e.currentTarget) this.close();
          },
        },
      },
      h(
        "figure",
        null,
        h("img", { src: shotUrl(s), alt: name, width: s.w, height: s.h, "data-lightbox-img": "" }),
        h(
          "figcaption",
          null,
          many ? step(-1) : null,
          h("span", { class: "grow" }, many ? `${name} · ${this.at + 1} of ${this.shots.length}` : name),
          many ? step(1) : null,
          h(
            "button",
            {
              class: "lbstep",
              type: "button",
              "aria-label": "Close the picture",
              "data-lightbox-close": "",
              on: { click: () => this.close() },
            },
            svg(ICONS.x),
          ),
        ),
      ),
    );
    this.el.replaceChildren(view);
  }
}
