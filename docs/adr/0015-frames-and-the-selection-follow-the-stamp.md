# 0015. Frames and the selection follow the stamp, not the element

- **Status:** Accepted. Amended by T-041: the selection on a list, frames on a list, the gone bar and what the layer follows (see the amendment at the end).
- **Date:** 2026-12-02
- **Deciders:** the agent on T-033, from the glitch hunt of 2026-12-02. The ticket asked to decide whether D7 is intended. The agent on T-041 wrote the amendment from the second glitch hunt; the lead set the identity rule.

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

## Amendment: lists (T-041, 2026-12-02)

### Context

On a list, many elements share one stamp. The second glitch hunt found that "the element at the same place" goes wrong there:

- D2-1: after a filter, two selections were found again as one element. The layer keyed the outline by element, so each draw left one more outline on the page.
- D2-2: when the selected row left, the selection took another row at its place, and stayed there.
- D2-3: a frame on a list stamp missed the items that came back after a filter. The layer noticed only elements that left.
- D2-8: the open bar of a gone frame stayed over the page after a modal closed. The address had not changed.
- D2-9, D2-10, D2-11: the layer did not follow CSS keyframe animations, followed every transition on the page, and stopped following after 3 s.

The options for "the same list":

1. The count of elements with the stamp. A filter or the next page can have as many items.
2. The words of the selected item. A write can change them.
3. The words of the items on both sides. Repeated words, such as "Paid" on many badges, can match by chance.

### Decision

- **A selection holds its spot.** Each selection keeps its stamp, its place among the elements with that stamp, how many elements have the stamp, and the words of three items: the one before it, its own and the one after it. An item's words are the text of the largest box around the element that holds no other element of the list, such as its table row. So a badge's item names its row's customer. While the element is on the page, its spot follows it at each placement, such as after a sort.
- **It is found again only in the same list.** A selection whose element left is found again at its place only when the list has as many elements, and the item at that place has the same words, or the items on both sides of it have. A write may change the item's own words; the items around it stay. One element with the stamp is the same list, as before (D7).
- **Else it stays gone.** Its outline hides and its chip stays. It comes back when its list is back. The quick chat sits beside the first selected element that is on the page, and hides only while none is.
- **One element, one selection.** A selection is never found on an element that another selection has. The outline of a selection is keyed by the selection, not by its element. A draw removes an older drawing with the same key, so no outline is left behind.
- **A frame on a list grows with the list.** Each placement counts the elements with the selected stamps. When the count changed, the layer draws again before it places, in the same frame.
- **The open bar of a gone frame hides when its part of the page goes.** The layer keeps the stamp of the nearest stamped element around the bar's element, such as a modal's header. The bar stays only while an element with that stamp is on the page, and the address rule still holds. A take that removes the element keeps that part; a closed modal or a new page takes it away.
- **The layer follows motion that can move a drawing.** That is a CSS transition or keyframe animation of an element that the layer draws on, of an element around one, or of an element that a gone frame looks for, such as a drawer that slides in. It follows each one to its end; an endless animation for one round. On other elements, it follows only motion that changes the layout, such as a height. A transform, an opacity or a colour there moves no drawing.
- **Alt in a text field is typing.** While an input, a textarea or an editable element has the focus, Alt shows no hover, and Alt with ↑ or ↓ moves the caret, not the hover.

### Consequences

- A selection on a list stays on its own item through a filter, a loading state and a sort.
- A take that changes the words of every item of a list, and makes React put new elements in their place, leaves a selection on that list gone. The person selects the item again.
- A list that gained or lost an item while the selection was gone keeps the selection gone.
- Each placement runs one query for each selection and each frame.
- A take that removes the selected element together with the stamped element around it hides the open bar until an element is back. Alt+O still works.
- A motion that only moves the element itself, elsewhere on the page, costs no placements.
