# 0007. A new ask builds on the take that serves the selected elements

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** the lead (T-022, found with T-019: "a new ask builds on the take shown last ... the new take starts from the wrong take and covers the first ask's file").

## Context

Since ADR 0006, each ask shows one take, and the app serves them together. A new ask still built on one take: the take shown last (`ThreadState.shown`). With ask 1's take on a card and ask 2's take on a chart, an ask about the card built on ask 2's take. The new take then held the chart change, started the card from the disk, and covered ask 1's card file.

The questions were: which take to pick, what to do when the selection spans asks, what a queued ask does (T-021), and whether only the overlay picks or the core picks too.

Options for where the rule lives:

1. Only the overlay picks, and sends `AskRequest.base`. The core keeps "the take shown last" for an ask without a base. Simple, but an overlay that sends no base (an old one, or the new one when no take may serve) gets a different base from the core than the composer said.
2. The core picks by the selection when the ask names no base, with the same rule as the overlay. The selection is in every ask already (`context.selection` stamps).

## Decision

- **The rule.** A file's take is the newest shown take that holds it; an older shown take that holds it too is covered and serves nothing. A new ask builds on the take that serves the selected elements' files. When they show takes of more than one ask, it builds on the newest. When no shown take holds those files (the element's styles may be in a take while its own file is not), it builds on the take shown last, as before.
- **The queue.** A queued ask builds only on a take of a finished run (T-021). From the takes that serve the selection, it picks the newest finished one. When only the working run or a waiting ask serves the selection, it starts from the disk, not from the take shown last: that take is about other elements.
- **Both pick.** The overlay picks (`packages/overlay/src/base.ts`, `pickBase`), names the base in the composer, and sends it. The core picks by the same rule when an ask names no base (`core.ts`, `submit`). A named base always wins. The overlay bundle cannot import the core's code (its alias points at `contracts.ts`), so the rule is in both packages, each with its own tests.
- **The composer** names the base. When the selection spans asks, it names the ask and says it is the newer one: "On Take 1 of ask 2, the newer ask"; queued: "it builds on Take 1 of ask 2".

## Consequences

- An ask about one ask's element keeps that ask's change and leaves the other asks' takes alone.
- An overlay from before T-022 sends the take shown last as the base, so it keeps the old rule against a new core.
- With elements of two asks selected, the new take still holds only one ask's change. A base of every shown take would need a merge.
- The rule is written twice. A change to it must change `pickBase` and `submit` together; their tests cover the same cases.
