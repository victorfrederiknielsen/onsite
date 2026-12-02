# 0013. The take card and the frame bar keep the place they opened in

- **Status:** Accepted. Amends ADR 0011 (the bar's status line) and ADR 0012 (where the card sits). Amended by T-042 (see the end).
- **Date:** 2026-12-02
- **Deciders:** the lead, from the glitch hunt of 2026-12-02 (T-032). The person asked for tests that find "UI moving from one place to another".

## Context

The glitch hunt measured the overlay frame by frame in a real Chrome. The card and the bar moved for reasons the person did not cause:

- The card's right spot started at the frame's right edge. The bar above the frame is often wider than the element, so that spot hit the bar and failed. A small width change, such as a slider's release or [O], then flipped the card 519 px to another side.
- The card's fallback, "beside the bar", could land inside its own frame or under the panel.
- The bar remembered only "below". A scroll or the status line moved it below its element, and it stayed there.
- The newest run was placed first, so a queue tag pushed the open bar 309 px aside.
- Expand comes and goes at the end of the bar while the chat opens and closes. On a bar that is lined up by its right edge, the tags moved 34 px.
- The card was placed against the panel's old place, then the panel moved without a new placement.

The options for each:

1. **Where the card's spots start.** From the frame (as before), or from the frame and its bar as one block. The block makes the card's place independent of the element's width while the bar is wider.
2. **What the card remembers.** Nothing, its side, or its spot: the side plus the edge and the row it lines up with. A side alone still moved the card 50 px on the same side when the panel closed.
3. **When nothing is free.** Beside the bar (as before), or the spot that covers the least, weighted by what it covers.
4. **A status line with no room.** Move the bar to the other side of the element (T-028), push the row over the element's edge, or hide the line. The chat is open whenever the line shows, and it shows the step too.
5. **Expand.** Keep an empty slot at the end of the bar while the chat is open, or place the bar by its widest row and let only its end change.

## Decision

- **The card** treats the frame and its bar as one block: right of it, else left, below or above. Right and left line up with the block's top, the frame's top, or just under the bar, then try the frame's own edge. A spot is free when it is in the viewport and off its own frame, every bar and tag, the frames of other asks and the panel. A strip narrower than the card, but at least 160 px, narrows the card into it. The card is measured without its narrow layout, and at a strip's width when it narrows.
- **The card keeps the spot it opened on** (side, edge and row) while that spot is free, then that side, also narrowed. A new card of another run, or a card closed and opened again, starts fresh.
- **When no spot is free**, the card goes where it covers the least. A covered pixel of the panel counts 8, of a bar 4, of its own frame 2, of another ask's frame 1. A spot fully inside its own frame counts only when no other spot exists. The candidates are beside the bar and the block, the corners of the viewport, and beside the panel, narrowed to the space there.
- **Bars are placed in this order:** the open bar, the tags of runs that work, folded bars, queued asks; the newest first in each. Each keeps off the elements of other asks and the ones placed before it when a side has room for that.
- **A bar keeps the side it opened on**, above or below, while that side fits. The memory belongs to the kind of control (bar, tag, fold, queue) and goes when that changes.
- **A bar's place comes from its row at its widest**: its height without the status line, its width with expand. The status line goes on the side away from the element when it fits there. Else it hides.
- **The card is placed against the panel's place at its anchor**, not against its box during a snap or its entrance. A snap places the layer again in the same frame.

## Consequences

- A width change of the element by up to the bar's overhang, the chat that opens or closes, a queue tag and the panel's snap no longer move the card or the bar.
- A card can stay in a narrow strip after a full-width spot frees up. It moves only when its spot or side has no room.
- While the chat is open on a heading near the top of the window, the bar shows no step line. The step is in the chat.
- While the chat is open, a bar that sits left of its element, or at the right edge of the window, ends 34 px short of its usual end: the slot of expand.
- The card can still slide on its side when the element grows past its bar (A4): it follows the element's edge.
- The cost weights are a guess from the glitch hunt's layouts. A new layout that puts the card in a bad spot is a test case for `cardSpot` in `frames.test.ts`.

## Amendment (T-042, 2026-12-03): with the panel open and while the page scrolls

The second glitch hunt found the card still moving with the panel open. The strip beside the frame measured to the window's edge, so the panel left no strip and the card flew to another side (A2-2). While the page scrolled past the panel, the card switched sides again and again (B2-2). A slider's release moved the card up by the chips row (A2-5). A second ask nearby sent the card over the sidebar (A2-6). The quick chat lay on the card (B2-6).

- **The strip ends at the panel's edge** when the panel is on that side of the frame, and else at the window's edge. So the card keeps its side, narrowed, when the panel takes the room for the whole card.
- **More rows.** Beside the block, the card tries the block's top, the frame's top and just under the bar, as before. Then it tries the rows just past the other bars, tags, frames and the quick chat, nearest first, within `CARD_REACH` (120 px) of the block. These come after below and above, and before a narrow strip. They do not go past the panel: the panel stays put while the page scrolls, and the card would stay with it.
- **While the page scrolls, the card keeps the spot where it is**, not the spot it opened on. When that side has no room, the card holds its place beside its frame for `CARD_HOLD` (300 ms). It changes sides only when the side has had no room that long. When the scroll rests, the spot it opened on comes first again. So it changes sides at most once per scroll, never back and forth.
- **The chips row has its room.** The card is placed at its height with one row of chips, also when no option moved yet. A moved option fills that room and the card does not move.
- **A take switch** places the card against the new element. In the first `CARD_SETTLE` (600 ms) after a card shows, a change of its frame's size gives it a new spot: the page shows the new take a frame or more after the card.
- **A take that removes its element** shows its card beside the element's last place. The layer keeps where the frame was from its bar; the bar stays at its last place (T-033).
- **The quick chat and the card keep off each other.** The card counts the quick chat as a bar. The quick chat tries its sides in its usual order and takes the first that fits off the card.
- **A bar over a tall element** stays at the viewport's edge, over the element, when the side it keeps has no room, as a sticky header does (B5). This holds when the element and its bar do not fit the viewport together. A shorter element still sends its bar to the other side while the side it keeps has no room (B4).
- **On a resize**, the card keeps off the place that the panel goes to when the resize rests, so the card moves once, with the panel (B10).

The cost: with the panel open, a card can be narrow where a whole card fits on another side. While the page scrolls, a card can cover the panel's edge for up to 300 ms. A bar over a tall element covers the element's top row.
