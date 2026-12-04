// The overlay's icons, as constant SVG markup from the design canvas.
// Colours come from the --os-* tokens.

/**
 * The four corner brackets. Each one is a 12-unit dash of one path
 * round the square, 96 units long from the middle of its left edge, and
 * its offset puts it on its corner. The logo motion (logo.ts) moves a
 * bracket with its dash offset.
 */
const CORNERS = [0, 1, 2, 3]
  .map(
    (i) => `<path d="M4 10V4H28V28H4Z" pathLength="96" stroke-dasharray="12 84" stroke-dashoffset="${-24 * i || 0}"/>`,
  )
  .join("");

/**
 * The Onsite mark: four selection corners around one dot. With `pulse`,
 * the dot pulses (a run works). With `live`, it is a logo that the logo
 * motion moves while a run works (logo.ts, logoMark).
 */
export function mark(size: number, stroke: number, pulse = false, live = false): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true" style="overflow:visible"${live ? ' data-logo="" data-key="logo"' : ""}><g fill="none" stroke="var(--os-ink)" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${CORNERS}</g>${pulse ? '<circle class="dotpulse" cx="16" cy="16" r="4.5" fill="var(--os-mark)"/>' : ""}<circle cx="16" cy="16" r="4.5" fill="var(--os-mark)"/></svg>`;
}

const icon = (body: string, size = 14, extra = "") =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${body}</svg>`;

export const ICONS = {
  select: icon('<path d="M4 4l7 17 2.5-7.5L21 11z"/>'),
  alt: icon('<rect x="3" y="3" width="18" height="18" rx="3" stroke-dasharray="3 3"/>'),
  close: icon('<path d="M6 9l6 6 6-6"/>', 16),
  read: icon('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  list: icon('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  /** A look at the page: a picture frame. */
  look: icon(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  ),
  write: icon('<path d="M4 20h4L19 9l-4-4L4 16z"/>', 14, ' style="color:var(--os-accent-text)"'),
  done: icon('<path d="M5 12l5 5 9-10"/>', 14, ' style="color:var(--os-add)" stroke-width="2.4"'),
  error: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>', 14),
  keep: icon('<path d="M12 4v12M6 10l6 6 6-6M5 20h14"/>', 14),
  undo: icon('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', 14),
  more: icon('<path d="M6 9l6 6 6-6"/>', 12),
  /** Three dots: the menu. */
  dots: icon(
    '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    14,
  ),
  back: icon('<path d="M15 6l-6 6 6 6"/>', 16),
  next: icon('<path d="M9 6l6 6-6 6"/>', 14),
  export: icon('<path d="M12 15V4M7 9l5-5 5 5M5 14v5h14v-5"/>', 14),
  skills: icon('<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/>', 14),
  preset: icon('<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', 14),
  settings: icon(
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    14,
  ),
  hide: icon(
    '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    14,
  ),
  show: icon('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 14),
  edit: icon('<path d="M4 20h4L19 9l-4-4L4 16z"/>', 14),
  trash: icon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', 14),
  plus: icon('<path d="M12 5v14M5 12h14"/>', 14),
  /** Two stacked sheets: a newer ask's take lies over this take's file. */
  layers: icon('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', 12),
  /** A sheet with a folded corner: your file as it is on disk. */
  original: icon('<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>', 14),
  // The composer's icons: lucide 0.469, at 16 px unless the call says otherwise.
  /** lucide arrow-up: send. */
  send: icon('<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>', 18),
  /** lucide list-plus: queue after the run that works. */
  queue: icon(
    '<path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="M18 9v6"/><path d="M21 12h-6"/>',
    17,
  ),
  /** lucide message-square-plus: pin as comment. */
  pinComment: icon(
    '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v6"/><path d="M9 10h6"/>',
    16,
  ),
  /** lucide layers: the number of takes. */
  takes: icon(
    '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    16,
  ),
  /** lucide square, filled: stop the run. */
  stop: icon('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>', 16),
  /** lucide x: skip the shown take, on the frame's bar. */
  skip: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 15, ' style="stroke-width:2.2"'),
  /** lucide check: keep the shown take, on the frame's bar. */
  check: icon('<path d="M20 6 9 17l-5-5"/>', 15, ' style="stroke-width:2.2"'),
  /** lucide x, small: leave a chip out. */
  x: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 12),
  /** lucide scan: an element chip. */
  element: icon(
    '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/>',
    12,
  ),
  /** lucide message-square: a comment chip. */
  commentChip: icon('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', 12),
  /** A speech bubble with two lines: the note card of a take, on the frame's bar. */
  note: icon('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>', 16),
  /** A mouse with its left button pressed: a click. */
  mouse: icon(
    '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v6"/><path d="M12 3a6 6 0 0 0-6 6h6z" fill="currentColor" stroke="none"/>',
    14,
  ),
};

// ─── The panel's take bar ──────────────────────────────────────

/** The plain icons of the panel's take bar, as on the frame's bar: ✕ skips, ✓ keeps. lucide 0.469, at 16 px. */
export const BAR_ICONS = {
  /** lucide x: skip the chosen take. */
  skip: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 16),
  /** lucide check: keep the chosen take. */
  keep: icon('<path d="M20 6 9 17l-5-5"/>', 16),
  /** lucide maximize-2: open the full chat from the frame's bar. */
  expand: icon('<path d="M15 3h6v6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/><path d="M9 21H3v-6"/>', 16),
};
