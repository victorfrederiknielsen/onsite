---
id: T-012
title: The elements a run works on show a frame on the page, during the run and after it, with controls to switch, keep or skip
status: done
owner: overlay agent (after the dock work merges)
adr: 0002
---

## Why

The person, 2026-11-28: "When the agent is working on an element, that should be visible on the page as well even without alt selected. When it's done, keep displaying the frame, and allow controls on the frame to keep/switch between original/takes. Works well with asking for more than one take."

Today the page shows a run only as a one-time flash per write, and a take's elements only while ⌥ is held.

## Owns

`packages/overlay/`. No contract change is expected. The data is in `ThreadState`: the run's person entry holds its selection stamps. `GET marks` groups the changed elements by take, and `onsite:flash` names each write's marks.

## Done when

- [x] **While a run works,** the elements it works on carry a frame in the mark color: the ask's selected elements, plus each element a write touches as it lands. The frame shows that it is working (a quiet moving dashed border, or a soft shimmer) and has a small tag with the current step ("Editing ProjectCard.tsx"). A still frame and tag under reduced motion. It shows without holding ⌥, and the flash still plays on each write.
- [x] **After the run,** while any of its takes is open, the frame stays on the same elements, now still. One compact control bar sits on the main element (the first selected, else the first changed). It holds a segmented switch "Original · Take 1 · Take 2 · …" (with the take's concept in a tooltip), Keep and Skip for the shown take, and × to hide the frame. Hiding keeps the takes; the take bar and the ⌥ view still reach them.
- [x] Switching on the bar uses `POST show`, one HMR round, as the take bar does. The frame follows the elements across the HMR update: it finds them again by stamp, and adds the elements the shown take changed (from `GET marks`).
- [x] **Takes of 2 or 3** work well: each take's segment is labelled, the frame outlines the union of elements the run's takes change, and the elements the shown take changes get a stronger outline.
- [x] **Placement.** The bar sits outside the element: above it when there is room, else below, else inside the top edge. It stays inside the viewport, follows the element on scroll and resize, and never covers the element's content. Frames of several runs can coexist; only the newest run's bar is open, and older ones fold to a small tag that opens their bar.
- [x] Keyboard: the bar is focusable; Left and Right switch takes, Enter keeps, Escape closes.
- [x] The panel's move-out-of-the-way rule (dock ticket) treats a frame with its bar as a target.
- [x] No layout impact: everything draws in the overlay's fixed layer. `test/e2e/layout.test.ts` covers the frame and its bar. (In `test/e2e/frame.test.ts`, see the notes.)
- [x] Tests: the frame appears on ask with a selection, grows with writes, stays after the run, and goes when the run's takes are all kept or skipped or the person hides it; the switch, keep and skip on the bar; placement inside the viewport; reduced motion. One e2e step in `test/e2e/flow.test.ts` drives the bar. (In `test/e2e/frame.test.ts`, see the notes.)
- [x] Screenshots against the fake server and on the example app: working, done with one take, done with three takes, light and dark.

## Notes

### What changed

- `packages/overlay/src/frames.ts` (new): the model and the views.
  - `frameRuns()` lists the runs that show a frame: a run that works, or a run with an open take, that the person did not hide.
  - `runMarks()` takes the run's groups from `GET marks`: the union, and the shown take's groups as "strong".
  - `barRun()` picks the open bar. `barSpot()` and `clearOf()` place the bar and tags.
  - `renderFrameBar()`, `renderWorkTag()` and `renderFoldTag()` build the bar, the step tag and the folded tag.
- `layer.ts` draws the frames in the page layer: one box per element, then the tag or bar on the main element.
  - It gives the focus back to the same control after each draw, so the keys keep working across a switch.
  - The moving border shares one clock, so a new draw does not restart it.
  - When React puts new elements in place of framed ones, the layer finds them again by stamp on the next frame.
  - The newest run's control is placed first; an older run's tag moves to the right of it, or onto the next row.
- `overlay.ts` holds the frame state:
  - `liveMarks`: the marks of each write as its flash lands.
  - `frameMarks`: a separate `GET marks`, read again (debounced) when the takes, the shown take or the running run's writes change, and after each Vite update.
  - `hiddenFrames`: the runs hidden with ×, kept in `sessionStorage` (`onsite:hidden-frames`).
  - `chosenBar`: the bar the person opened, or closed with Escape. A new run resets it.
  - The global key handler sends key presses inside a bar to `PageLayer.frameKey()` first.
  - `targets()` and `goBack()` count the frame of the open bar (or of the running run) as a target.
- `styles.ts`: `.frame` (working, done, strong), `.frametag`, `.framefold` and `.framebar`, the `os-ants` keyframes, `MOTION.ants`, the `--os-shadow-md` token, and still fallbacks under reduced motion.

### Decisions

- **The frame's panel target is the main element and its bar, not every framed element.** One stamp marks the same element in every card of a list. With all of them as targets, the least-covered anchor sometimes covered the bar itself.
- **Escape folds the bar to its small tag; × hides the frame.** Escape is the gentle way out; × is the explicit one. A folded bar opens again from its tag.
- **The Alt view replaces the frames while it is on.** Both outline the same elements; together they clutter.
- **A busy bar does not fade.** While a switch waits for its HMR round, the bar is `aria-busy` and its buttons do nothing. Fading on every switch flickered.
- **Keep and Skip stay in the bar when Original shows**, faded (`aria-disabled`), so the bar keeps its width.
- **The bar and tags take the page's scheme**, like every drawing in the page layer.
- **The e2e coverage is a new file, `test/e2e/frame.test.ts`, not steps in `layout.test.ts` and `flow.test.ts`.** The playground agent works in those files at the same time. The new file checks the layout with the frame working and done (host hidden and shown in the same app state), and drives the bar: Original, Take 2, Keep.

### Tests

- `packages/overlay/src/frames.test.ts`: which runs show a frame, the step tag, the union and strong marks, which bar is open, placement (above, below, inside, inside the viewport), and an older tag moved off a newer bar.
- `packages/overlay/dev/overlay.test.ts`, "the frame of a run":
  - the frame and tag while the run works, growing with a flash;
  - the bar after the run, with switch, skip and keep, until the frame goes;
  - skip all, then undo, which brings the frame back;
  - × hides the frame, the takes stay open, and it stays hidden after a reload;
  - Left, Right, Escape, the folded tag and Enter;
  - only the newest bar opens;
  - the Alt view replaces the frames;
  - the panel keeps off the frame;
  - reduced motion;
  - nothing set on the app.
- `test/e2e/frame.test.ts` (real Chrome, fake agent): the layout with the frame working and done, the bar inside the viewport, and the bar switching and keeping.
- Screenshots: `/private/tmp/onsite-frame-shots/` (`fake-*` against the fake server, `app-*` on the example app).

### Rough edges

- On a dense page, the bar above the main element can cover a neighbour's content. Example: the title of the next card when the bar is wider than the card. The rule keeps only the framed element itself clear.
- While a take shows, a selected element whose stamp the take moved (lines added above it) is found only through `GET marks`. If the take did not change it, it drops out of the frame until Original shows.
- A click on Skip or Keep right after a switch does nothing until the switch's HMR round ends, as on the take bar.
- One stamp frames the element in every card that renders it. That is right for a component, but the frame can then cover a whole list.
- The bundle is now 116 kB (33 kB gzip). ADR 0002 still says about 88 kB.
