// The page context that the overlay sends with each ask and each comment:
// the selected elements, each with its stamp, a short outer HTML, its size
// and its components' props, and the page snapshot. An ask with no
// selection still sends the snapshot. All of it is untrusted; the server
// fences it in every prompt and export.

import type { PageContext, Scheme, Selection } from "@onsite/core";
import { COMP_ATTR, SELECTION_HTML_CAP, SRC_ATTR } from "@onsite/core";
import { propsOf } from "./props.ts";
import { snapshot } from "./snapshot.ts";

export { propsOf } from "./props.ts";
export { snapshot } from "./snapshot.ts";

const STAMPS = new RegExp(` (?:${SRC_ATTR}|${COMP_ATTR})="[^"]*"`, "g");

/** One selected element as the contract's Selection. */
export function selectionOf(el: Element): Selection {
  const sel: Selection = { src: el.getAttribute(SRC_ATTR) ?? "" };
  const comp = el.getAttribute(COMP_ATTR);
  if (comp) sel.comp = comp;
  sel.tag = el.tagName.toLowerCase();
  sel.html = el.outerHTML.replace(STAMPS, "").slice(0, SELECTION_HTML_CAP);
  const r = el.getBoundingClientRect();
  sel.w = Math.round(r.width);
  sel.h = Math.round(r.height);
  const props = propsOf(el);
  if (props.length) sel.props = props;
  return sel;
}

export interface ContextOptions {
  doc?: Document;
  /** The overlay's host, left out of the snapshot. */
  host?: Element | null;
  scheme?: Scheme;
}

/** The PageContext for an ask or a comment. */
export function pageContext(selection: Element[], opts: ContextOptions = {}): PageContext {
  return {
    selection: selection.filter((el) => el.isConnected).map(selectionOf),
    page: snapshot(opts),
  };
}
