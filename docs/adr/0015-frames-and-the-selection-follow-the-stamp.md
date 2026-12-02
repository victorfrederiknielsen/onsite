# 0015. Frames and the selection follow the stamp, not the element

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** the agent on T-033, from the glitch hunt of 2026-12-02. The ticket asked to decide whether D7 is intended.

## Context

A frame, its bar and the selection held references to DOM elements. React puts new elements in place of old ones after a write, a route change or a filter change. The glitch hunt found:

- D1: a frame and its bar did not come back after Back or a filter change. Only a draw looked for the elements again, and nothing drew.
- D2: the selection and the quick chat went when a write replaced the selected element. The typed text was hidden.
- D10: a take that removes the selected element hid its bar, with Keep, Skip and [O].
- D7: a frame moved to an element with the same stamp on another page.
- B3: a card and bar that were almost all on screen vanished in one frame when their element scrolled off.
- B13: the quick chat followed its element off screen and kept the focus.

The options:

1. **When to look again.** At each draw (as before), on a timer, or each time the layer places its drawings.
2. **While a frame's elements are gone.** Hide the bar (as before), keep every bar at its last place, or keep only the open bar there.
3. **The same stamp on another page (D7).** Frame that element, or tie a frame to the address of its ask.
4. **An element off screen.** Hide its bar and card when the element leaves (as before), or keep them while most of them is on screen.

## Decision

- **Frames and the selection are found by stamp.** Each time the layer places its drawings, it checks two things. Did an element that a frame outlines leave the page? Is an element of a frame whose elements were all gone back? Then it draws again before it places, in the same frame. The selection keeps each element's place among the elements with its stamp, and finds the element at that place again.
- **D7 is intended.** An element with the frame's stamp on another page carries the frame. The stamp names the line in the source that the take changes, and every element from that line shows the change. One stamp already frames each card of a list in the same way.
- **The open bar of a gone frame stays at its last place** while the page has the address that its element came with, so Keep, Skip and [O] stay in reach. An element keeps the address of the moment the layer first saw it: a route change sets the new address before the app takes the old page away. On another address, and for a tag, the bar hides until an element is back. A gone selected element stays in the selection; the quick chat hides and comes back with it.
- **Off screen, a bar and the card move with their element.** They show while at least half of their box is on screen. The card keeps its place beside the frame from when the frame was last on screen, so it scrolls away with the page. The quick chat hides as soon as its element is off screen, and takes its focus with it.

## Consequences

- Back, Forward, a filter change and a write no longer drop a frame, a bar or the selection.
- A frame can show on a page other than the one the person asked on.
- The address is a guess at "the same page". An app that changes the address without a new page, such as a filter in the query, hides the open bar until the elements come back.
- While a frame is gone, each placement runs one query for its stamps.
