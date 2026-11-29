---
id: T-025
title: The composer is a pill with icons, and its selection tab docks to the element's frame
status: next
owner: unassigned
adr:
---

## Why

The person asked for a redesign of the chat textarea: "Use iconography (lucide), instead of text generally. Remove the ⌘↵ to send, it's understood. Takes becomes an option instead of tabs. The current selections can sit outside the box (smooth rounded borders connection kinda thing). The quick chat should have some padding if there is space for it, so it fits better and more connected to the frame." Three versions were mocked (artifact "Onsite composer versions": A Pill, B Tray, C Docked tag). The person chose, 2026-11-29: "I like the pill, but we should not have the open in chat + close there, it should just be the selected items. The docked tag is correct here, but use Pill's styling."

## Owns

`packages/overlay` (views.ts composer, quick.ts, overlay.ts, icons.ts, styles.ts), `test/e2e`, `README.md`.

## Done when

- [ ] The composer, in the quick chat and in the panel, is version A "Pill": a rounded box (radius about 22 px, min height 44 px) with a textarea that starts as one line and grows to about 120 px, and the actions inside the box on the right, as icons only (lucide, inline SVG): Takes, Pin as comment, Stop (while a run works), Send (round amber button, arrow up) or Queue (while a run works).
- [ ] Takes is an option, not a segmented control: a layers icon with a count badge (×1, ×2, ×3); each click steps 1 → 2 → 3 → 1; the badge turns amber at 2 and 3.
- [ ] No hint line. No "⌘↵ to send". Every icon button has an aria-label and a tooltip with its shortcut (⌘↵ Send or Queue, ⌥↵ Pin as comment, ⌘⇧↵ Open in the chat, Esc Close). The tooltips also carry what the hint said: what Pin pins on, the take a new ask builds on, a full queue.
- [ ] The selected elements (and chosen comments) sit outside the box on a white tab that grows out of the box's edge with inward-curved corners, one outline around box and tab (version A's look). Each chip has an icon and an × to leave it out.
- [ ] Quick chat: the tab docks to the element's frame, as version C did with its amber tag but in Pill's white style: placed below the element, the tab's top edge touches the frame's bottom edge, so one shape runs from the frame into the card. Placed above, the tab sits on the box's bottom edge and touches the frame's top edge. Placed beside, the tab stays on top and the card keeps a small gap. With room, the card keeps breathing space from the viewport edges.
- [ ] The quick chat has no Open in the chat and no Close buttons. Esc and a click outside close it; ⌘⇧↵ and a double tap of ⌥ open the full chat.
- [ ] The placeholder keeps the words: "Say what to change", or "Refine Take 2 · ask 1, or ask for something else".
- [ ] Reduced motion, focus rings, both schemes (Graphite light and dark), and no change to the app's layout.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
