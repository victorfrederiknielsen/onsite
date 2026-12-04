// The title of a new ask: a short name for what the person selected, such
// as "Budget". The overlay sends it with the ask's first message. It
// reads the selected element only; it sets nothing on it.

import { ASK_TITLE_MAX, COMP_ATTR } from "@onsite/core";

/** The roles whose name comes from the element's own text. */
const FROM_TEXT =
  "button, a[href], summary, label, legend, caption, th, h1, h2, h3, h4, h5, h6, [role=button], [role=link], [role=tab], [role=menuitem], [role=heading], [role=option]";

/** The headings that can name an element. */
const HEADING = "h1, h2, h3, h4, h5, h6, [role=heading]";

/** Text as a title: one line, at most ASK_TITLE_MAX characters. "" when nothing is left. */
export function titleText(s: string | null | undefined): string {
  const t = (s ?? "").replace(/[\s\p{Cc}]+/gu, " ").trim();
  return t.length > ASK_TITLE_MAX ? `${t.slice(0, ASK_TITLE_MAX - 1).trimEnd()}…` : t;
}

/** An element's accessible name, as far as a title needs it: its label, its alt text, or the text of a role that takes its name from it. */
function accessibleName(el: Element): string {
  const label = titleText(el.getAttribute("aria-label"));
  if (label) return label;
  const ids = el.getAttribute("aria-labelledby")?.split(/\s+/).filter(Boolean) ?? [];
  const by = titleText(ids.map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "").join(" "));
  if (by) return by;
  if (el.matches("img, area, input[type=image]")) {
    const alt = titleText(el.getAttribute("alt"));
    if (alt) return alt;
  }
  return el.matches(FROM_TEXT) ? titleText(el.textContent) : "";
}

/**
 * The nearest heading's text: a heading inside the element, else a
 * heading just before it among its siblings.
 */
function headingText(el: Element): string {
  const inside = el.querySelector(HEADING);
  if (inside) return titleText(inside.textContent);
  for (let p = el.previousElementSibling; p; p = p.previousElementSibling) {
    if (p.matches(HEADING)) return titleText(p.textContent);
  }
  return "";
}

/**
 * The title for a new ask on an element: its accessible name, else the
 * nearest heading's text, else its component's name, cut to
 * ASK_TITLE_MAX characters. "" when none is found: the core then names
 * the ask.
 */
export function askTitleFor(el: Element | undefined): string {
  if (!el) return "";
  return accessibleName(el) || headingText(el) || titleText(el.getAttribute(COMP_ATTR));
}
