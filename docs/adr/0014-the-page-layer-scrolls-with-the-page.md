# 0014. The page layer scrolls with the page

- **Status:** Accepted. Amends ADR 0002 (the overlay's host is no longer fixed). Amended by T-040 (see the end).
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
- A bar, tag or card clamped to the viewport's edge moves with the page for one frame, then back to the edge. (The amendment fixes this.)
- A sticky container counts as stuck when it sits at its `top` or `bottom` offset. One that a short parent pushes off the edge switches to the page on the next placement. Left and right sticky offsets are not read. (The amendment moves most of this into lanes.)
- Each placement does one more layout, for the clip boxes. It is a small one: the boxes are out of flow.
- A test that clicks an overlay part while it plays its entrance may now scroll the page. Playwright retries such a click with `scrollIntoView`, and an element in page space can scroll. The overlay itself never scrolls the page.
- An app with `direction: rtl` on the root has its page to the left of the document's corner. The clip box does not cover it there yet.

## Amendment (T-040, 2026-12-03)

The round-2 glitch hunt found four faults in page space. Each one needed a choice.

**A clip box held the page at an old height (B2-1).** A clip box got the document's size at each placement and kept it until the next one. With nothing drawn, no placement came. So a page that a CSS transition made shorter, with no change to the DOM, kept its old height: the screen went blank, and the next wheel tick jumped 1500 px. The options:

1. Give a space no size while nothing in it shows.
2. Place again on every layout change: a ResizeObserver on the root and the body.

We do both. A space where nothing shows has a clip box of 0 × 0, so a person who does not use Onsite has a page as tall as without it. While something shows, the observer places again in the same frame when the root or the body changes size. The rule stays: a clip box is never larger than the content.

**Parts held at the viewport's edge moved for one frame (B2-3, A2-3).** A bar, card, label, pin or the quick chat that the viewport's edge holds, beside a tall element, stayed in page space. So the scroll moved it with the page for one painted frame, and the next placement put it back. The bar of a frame whose elements are gone keeps its viewport place, so it shook the same way. The options:

1. Find the held parts by their place: near an edge, beside an element that crosses it. Simple, but it guesses, and a bar stacked under a held bar is not near the edge.
2. Ask the placement: run it again with every box that scrolls 1 px lower and 1 px higher. A part that stays where it is either way is held.

We chose option 2 (`held()` in space.ts). It uses the placement code as it is, so it is right for every rule that the placement has. A held part takes `position: fixed` at the same viewport pixels; the next placement that finds it beside its element gives it its page place again. The switch does not move it. One way is enough: at the top of the page only a scroll down can come, and at the end only a scroll up. The bar of a gone frame is always fixed. The quick chat does the same check in `placeQuick`.

**Drawings in a sticky container overshot for one frame (B2-4).** A placement decided whether a sticky container was stuck. Where it starts or stops sticking, the decision was one frame late, by up to one wheel tick. The options:

1. Decide at the placement, as before, with a guess for the next frame. The overshoot stays up to one tick.
2. Let the browser decide in the frame that it paints. The overlay copies the container: a lane (space.ts) has a box with the place and size of the container's containing block, and in it a sticky box of the overlay's own with the container's size, sticky offsets and normal place. The drawings of the container's elements go in the lane.

We chose option 2. The container's normal place is known only while it does not stick; until then the lane takes it as the first thing in its block. Its origin box goes on the viewport at each placement, so a wrong guess shows only in motion, never at rest.

**The wheel stopped over parts with nothing to scroll (B2-7).** `overscroll-behavior: contain` also stops the wheel at an area that cannot scroll, such as the quick chat's one-line field. Now, on each axis where an area cannot scroll, its own style sets the value back to `auto` (wheel.ts). The check runs when the pointer comes over the area and on each wheel tick. A class that a render sets would be lost on the next render; the style is kept.

### Consequences of the amendment

- With nothing drawn, Onsite adds nothing to the page's size. With something drawn, a size change of the root or the body places the drawings again in the same frame. A size change that neither shows, such as content in an absolutely positioned box, waits for the 500 ms safety net.
- Each placement runs the placement of each bar, card, label and the quick chat two more times. It is pure math with sizes measured once.
- A part held at the edge is fixed in both axes. A horizontal window scroll moves its element and not the part, for one frame.
- Only a sticky container that sticks in the viewport, and is the only one around its element, gets a lane. Nested sticky containers and a quick chat in a sticky container use the old choice at the placement. A lane takes the parent as the containing block: a grid item in a grid with more than one row sticks inside its grid area, which the lane does not copy.
- A drawing in a lane is in the lane's stacking context: the lane's sticky box is one layer, so a card in it does not cover a bar outside it.
- The first wheel tick over an area whose content changed under a still pointer can still go to the old choice.
