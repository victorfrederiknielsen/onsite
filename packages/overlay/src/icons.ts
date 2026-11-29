// The overlay's icons, as constant SVG markup from the design canvas.
// Colours come from the --os-* tokens.

const CORNERS = '<path d="M5 11V5h6"/><path d="M21 5h6v6"/><path d="M27 21v6h-6"/><path d="M11 27H5v-6"/>';

/** The Onsite mark: four selection corners around one dot. With `pulse`, the dot pulses (a run works). */
export function mark(size: number, stroke: number, pulse = false): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true" style="overflow:visible"><g fill="none" stroke="var(--os-ink)" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${CORNERS}</g>${pulse ? '<circle class="dotpulse" cx="16" cy="16" r="4.5" fill="var(--os-mark)"/>' : ""}<circle cx="16" cy="16" r="4.5" fill="var(--os-mark)"/></svg>`;
}

const icon = (body: string, size = 14, extra = "") =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${body}</svg>`;

export const ICONS = {
  select: icon('<path d="M4 4l7 17 2.5-7.5L21 11z"/>'),
  comment: icon('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>'),
  alt: icon('<rect x="3" y="3" width="18" height="18" rx="3" stroke-dasharray="3 3"/>'),
  scheme: icon(
    '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>',
    15,
  ),
  close: icon('<path d="M6 9l6 6 6-6"/>', 16),
  read: icon('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  list: icon('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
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
  /** Two arrows out to the corners: open in the chat. */
  expand: icon('<path d="M14 4h6v6"/><path d="M20 4l-7 7"/><path d="M10 20H4v-6"/><path d="M4 20l7-7"/>', 15),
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
  /** Two stacked sheets: a newer ask's take lies over this take's file (T-019). */
  layers: icon('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', 12),
  /** A sheet with a folded corner: your file as it is on disk (T-023). */
  original: icon('<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>', 14),
  /** A mouse with its left button pressed: a click. */
  mouse: icon(
    '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v6"/><path d="M12 3a6 6 0 0 0-6 6h6z" fill="currentColor" stroke="none"/>',
    14,
  ),
};
