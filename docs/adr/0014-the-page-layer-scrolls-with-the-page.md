# 0014. The page layer scrolls with the page

- **Status:** Accepted. Amends ADR 0002 (the overlay's host is no longer fixed).
- **Date:** 2026-12-02
- **Deciders:** the lead, from the glitch hunt of 2026-12-02 (T-034). The person asked for tests of "scrolling while things are open".

## Context

The page layer was a `position: fixed` box in the shadow root. A scroll listener on the main thread moved each drawing to its element on the next animation frame. Chrome scrolls the page on its compositor thread and paints that frame before any script runs. So on each wheel tick, one painted frame showed every frame, mark, bar, card and the quick chat at its old place: about 100 px off with a real wheel. DOM boxes never show this; only painted frames from Chrome's screencast do (B1).

The options:

1. **Keep the fixed layer** and move the drawings sooner. No script runs before that frame is painted, so this cannot work.
2. **A scroll-driven animation** (`animation-timeline: scroll()`) that moves a fixed layer on the compositor. It maps the scroll's progress, not its pixels, so it needs the document's scroll range, and it goes wrong for some frames when the page grows without a DOM change, such as when an image loads. Firefox does not have it.
3. **CSS anchor positioning**, or outlines on the app's elements. Both need a style or an attribute on the app's elements. Rule 10 forbids that.
4. **Page space.** Put the drawings in the document's scrolling content, so the window scroll moves them with the page on the compositor.

For option 4, the drawings that are clamped to the viewport (bars, tags, cards, labels at an edge) can stay fixed, or move with the page. Fixed, they lag in the common case, while their element is in full view. Moving with the page, they lag only while clamped at an edge.

## Decision

Page space (option 4), with everything in it:

- The overlay's host is `position: absolute` at the document's top-left corner, with `overflow-anchor: none`. The dock, the panel, the menus and the toast stay `position: fixed`.
- A page space is two boxes of the overlay's own (`space.ts`). The clip box sits at the document's corner and has the document's size, with `overflow: clip`, so no drawing makes the document larger. In it, the origin box has the viewport's size and sits at the viewport's place in the document. The drawings go in the origin box and keep viewport pixels. So the placement code (T-032) does not change: the origin box is the one place that converts.
- Each placement first sets the clip boxes to 0 × 0, then reads the document's size. Otherwise a clip box would keep the document as large as it was when the page gets shorter.
- The page layer and the quick chat each have a page space. Bars, tags and cards move with the page too.
- A drawing of an element in a fixed container, or in a sticky container that is stuck to the viewport's edge, takes `position: fixed`, with the same viewport pixels. The example app's sidebar is such a container.
- An element's box is the part of it that its scroll areas show (B6). The walk up its parents follows the containing blocks, so an absolutely positioned element is not cut by the areas it escapes.
- Boxes within one viewport of the viewport are placed, not hidden, so the scroll brings them in already in place.

## Consequences

- On a window scroll, the drawings move in the same painted frame as the page. The screencast test in `test/e2e/scroll.test.ts` checks that.
- A scroll area inside the page, such as a table or a list, still moves its drawings from the scroll listener, one frame late. So does an app that scrolls in an element and not in the window.
- A bar, tag or card clamped to the viewport's edge moves with the page for one frame, then back to the edge.
- A sticky container counts as stuck when it sits at its `top` or `bottom` offset. One that a short parent pushes off the edge switches to the page on the next placement. Left and right sticky offsets are not read.
- Each placement does one more layout, for the clip boxes. It is a small one: the boxes are out of flow.
- A test that clicks an overlay part while it plays its entrance may now scroll the page. Playwright retries such a click with `scrollIntoView`, and an element in page space can scroll. The overlay itself never scrolls the page.
- An app with `direction: rtl` on the root has its page to the left of the document's corner. The clip box does not cover it there yet.
