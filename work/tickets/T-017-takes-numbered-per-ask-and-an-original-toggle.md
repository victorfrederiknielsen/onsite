---
id: T-017
title: Each ask numbers its takes from 1, and Original is a toggle apart from the takes
status: done
owner: lead
adr:
---

## Why

The person, 2026-11-29: "I am not sure the incremental takes give a lot of information for the user, I think we should just reset to '1, 2..' every time, instead of 'take 5, take 6' kinda thing. Also the 'original' should be a toggle detached from the takes, so you can switch between original and any of the takes."

## Owns

`packages/core` (fold, export), `packages/agent` (prompt), `packages/overlay`, `test/e2e`, `README.md`.

## Done when

- [x] `TakeView.no` counts from 1 in each run. A reply's "Take 2" is the bar's 2; the fold no longer rewrites reply text.
- [x] The frame's bar and the panel's take bar show an Original toggle, then the takes as 1, 2, 3, then Skip and Keep.
- [x] Original shows the disk. A second press goes back to the run's chosen take: the take the person showed last.
- [x] While Original shows, the chosen take stays marked, and Keep and Skip act on it.
- [x] Left and Right switch takes on a frame's bar. O toggles Original. Enter keeps the chosen take.
- [x] The panel's take bar shows the takes of one ask: the shown take's, else the one shown last, else the newest. A label names the ask when more than one ask has open takes.
- [x] Lists that span asks name the ask: "Take 2 · ask 3" in Changes and Export, "Take 2 of Ask 1" in the export prompt, "take 2 of an earlier ask" in the agent's prompt for a refine.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- `core/src/fold.ts`: `no` is the build's per-run number. The reply rewrite (`TAKE_NO`) is gone.
- `core/src/export/export.ts`: `takeRef` names a take with its ask when the export holds more than one ask.
- `overlay/src/frames.ts`: `chosenTake`, `showsOriginal` and `renderTakeSwitch`, shared by the frame's bar and the panel.
- `overlay/src/overlay.ts`: `picked`, `lastRun`, `toggleOriginal` and `takeRun`. The "+N" take menu is gone: one ask has at most three takes.
- `overlay/src/words.ts`: `takeRef`. The done and stopped lines match takes by run.

### Tests

- `fold.test.ts`: a second run numbers its takes from 1.
- `dev/overlay.test.ts`: the take bar (one ask, the Original toggle, names with the ask), and the frame's bar (O, Left at the end stays on take 1, Keep while Original shows).
- e2e flow: the second ask's takes are 1 and 2, and Original toggles back to take 2.

### Rough edges

- Old logs need no change: the log keeps the agent's reply as written, and only the fold renumbered it.
- The thread's comment card says "on Take 2" without the ask.
