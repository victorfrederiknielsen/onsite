---
id: T-012
title: The elements a run works on show a frame on the page, during the run and after it, with controls to switch, keep or skip
status: next
owner: overlay agent (after the dock work merges)
adr: 0002
---

## Why

The person, 2026-11-28: "When the agent is working on an element, that should be visible on the page as well even without alt selected. When it's done, keep displaying the frame, and allow controls on the frame to keep/switch between original/takes. Works well with asking for more than one take."

Today the page shows a run only as a one-time flash per write, and a take's elements only while ⌥ is held.

## Owns

`packages/overlay/`. No contract change is expected. The data is in `ThreadState`: the run's person entry holds its selection stamps. `GET marks` groups the changed elements by take, and `onsite:flash` names each write's marks.

## Done when

- [ ] **While a run works,** the elements it works on carry a frame in the mark color: the ask's selected elements, plus each element a write touches as it lands. The frame shows that it is working (a quiet moving dashed border, or a soft shimmer) and has a small tag with the current step ("Editing ProjectCard.tsx"). A still frame and tag under reduced motion. It shows without holding ⌥, and the flash still plays on each write.
- [ ] **After the run,** while any of its takes is open, the frame stays on the same elements, now still. One compact control bar sits on the main element (the first selected, else the first changed). It holds a segmented switch "Original · Take 1 · Take 2 · …" (with the take's concept in a tooltip), Keep and Skip for the shown take, and × to hide the frame. Hiding keeps the takes; the take bar and the ⌥ view still reach them.
- [ ] Switching on the bar uses `POST show`, one HMR round, as the take bar does. The frame follows the elements across the HMR update: it finds them again by stamp, and adds the elements the shown take changed (from `GET marks`).
- [ ] **Takes of 2 or 3** work well: each take's segment is labelled, the frame outlines the union of elements the run's takes change, and the elements the shown take changes get a stronger outline.
- [ ] **Placement.** The bar sits outside the element: above it when there is room, else below, else inside the top edge. It stays inside the viewport, follows the element on scroll and resize, and never covers the element's content. Frames of several runs can coexist; only the newest run's bar is open, and older ones fold to a small tag that opens their bar.
- [ ] Keyboard: the bar is focusable; Left and Right switch takes, Enter keeps, Escape closes.
- [ ] The panel's move-out-of-the-way rule (dock ticket) treats a frame with its bar as a target.
- [ ] No layout impact: everything draws in the overlay's fixed layer. `test/e2e/layout.test.ts` covers the frame and its bar.
- [ ] Tests: the frame appears on ask with a selection, grows with writes, stays after the run, and goes when the run's takes are all kept or skipped or the person hides it; the switch, keep and skip on the bar; placement inside the viewport; reduced motion. One e2e step in `test/e2e/flow.test.ts` drives the bar.
- [ ] Screenshots against the fake server and on the example app: working, done with one take, done with three takes, light and dark.

## Notes

### What changed

### Tests

### Rough edges
