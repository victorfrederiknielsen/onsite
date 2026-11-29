---
id: T-019
title: Each ask can show one of its takes at the same time as the other asks
status: done
owner: agent (worktree-agent-a3b7475a6d3252d71)
adr: 0006
---

## Why

Found with the queue (T-016). The page shows one take in total: showing a take of one ask shows the original for every other ask. With two asks on different elements, the person wants to see both changes at once.

## Owns

`packages/core` (contracts through the lead), `packages/vite` (takes.ts), `packages/overlay`.

## Done when

- [x] `shown` becomes one take per run. The plugin serves the shown takes of all runs together, in run order.
- [x] When two shown takes change one file, the newer one wins for that file, and the older frame says which ask holds the file.
- [x] Keep, skip and the Original toggle act per ask.
- [x] An old log folds into the new shape.
- [x] Tests in `npm run check`, offline.

## Notes

The design is in ADR 0006.

### What changed

- **Contracts** (types only):
  - `LogPayloads.shown` gets an optional `run`. With `run`, the switch is for that run only; `take: ""` is that run's original. Without `run`, the event keeps its old meaning: one take for the app, and `""` is the original for every run.
  - `ThreadState.showing: TakeId[]`: the shown takes, one per run at most, in run order. `ThreadState.shown` stays: the open take shown last.
  - `TakeView.covered?: Array<{ path; by }>`: the files of a shown take that a newer run's shown take holds, and that take.
  - `ShowRequest.run?`: with `take: ""`, the original for that run only. `ShowResponse.showing`.
  - `CoreEvent` `shown` gets `showing` and `before`.
  - `OnsiteCore.show(take, run?)`. The docs of `OnsiteCore.shownFiles()` and `changing.aside` say the new rules.
- **Fold** (`fold.ts`): one raw shown take per run, in switch order. `showing()`, `shown()` (the newest open one), `shownOf(run)`, `runOf(take)` and `covered()`. A keep clears the shown take of the kept take's run and of the runs of the takes it sets aside; a skip clears its own take.
- **Core** (`core.ts`):
  - The auto-show of take 1, the end of a run, a failed run and a stale take switch their own run (`shown { take, run }`). A person's switch stops a run's auto-show only when it is for that run.
  - `show(take, run?)`: a take shows for its run; `""` with a run shows that run's original; `""` alone shows the original for every run.
  - A keep sets aside only the other takes of its run and of the runs in its `base` chain. Before its writes, it switches those runs to the original, the kept run last (reason `keep`).
  - `checkStale` gives way per run, for every stale shown take that the change touched.
  - `shownFiles()` merges the shown takes in run order; the newer run wins a file, also a deleted one.
  - A comment records the shown take that serves the element's file, else the take shown last.
- **Plugin** (`takes.ts`, `plugin.ts`, `alt.ts`, `routes.ts`): `Shown` holds the IDs of the shown takes and their merged files, and returns the files whose served content changed. `onShown` uses `showing` and `before`: a keep stops serving the kept take with no round; a run's flash plays for each newly shown take; more than one stale switch joins the one update of the changed file. A write into a file that a newer run covers does not flash. `POST show` passes `run` and answers `showing`. The Alt view compares a take's file with the served one only.
- **Overlay**:
  - `frames.ts`: `showingOf()` (it also reads a state from before T-019), `shownOf()`, and `chosenTake`, `showsOriginal` and `runMarks` per run. `renderTakeSwitch` and `renderFrameBar` take a `SwitchView`, and show a note when the chosen take is covered: "Ask 2 holds styles.css", with the take and a way out in its title.
  - `overlay.ts`: `show(take, run?)` skips a switch that changes nothing, and unblurs the elements of the takes it switched. `toggleOriginal(run)` shows that run's original. `onState` marks each shown take as its run's chosen take. The stale toast compares the shown takes per run. The export picks every shown take by default.
  - `layer.ts`: the frames' bars and keys use `showing`. The Alt view's version menu checks the newest shown take of the group; its Original shows the original for that take's run.
  - `views.ts`: the panel's take bar shows per-ask state; the composer names the take with its ask when needed ("Refine Take 1 · ask 2").
  - `words.ts` `coverNote`, `icons.ts` `layers`, `styles.ts` `.covered`.
- **Fake server**: one shown take per run, `showing`, `covered`, `POST show` with `run`, and a keep that sets aside only its own ask's takes.
- **README**: "Compare, keep or skip" and "Limits". The old limit about hand edits was out of date since T-014; it now says what happens.

### Tests

- `core/src/fold.test.ts`, "the shown takes (T-019)": a log from before T-019 folds to one take for the app, through switches, the original, an old keep and its undo; the new shape shows one take per run in run order and names covered files; a skip or a keep drops only its run.
- `core/src/showing.test.ts` (new), with two asks where the second waits in the queue:
  - both show, and `shownFiles()` serves both; the log names each switch's run;
  - a shared file goes to the newer run, and the older take's `covered` says so, until the newer run shows its original;
  - Original per run, and back; the original for every run;
  - a switch within one run leaves the other run;
  - a keep of one run leaves the other run's shown take, and sets aside only its own run's other take;
  - a keep of a file that the other run's shown take holds makes that take stale, and its run gives way (`shown { take: "", run }`);
  - a hand edit makes one run's take stale and leaves the other;
  - at start, only the fresh take shows;
  - a keep of a take that refined another ask sets that ask's takes aside;
  - a comment records the take that serves its file.
- `core/src/core.test.ts`: a run's auto-show is not stopped by a switch of another run; it is stopped by the original for its own run; `show("", "nope")` is refused.
- `vite/src/takes.test.ts`: `Shown` with two runs changes only the files of the run that switched.
- `vite/src/server.test.ts`, on Vite 6 and the latest: two asks serve together; the newer ask wins the style, and the older take says so; the original for one ask is one update with that ask's files only; its take again is the same two files; a keep of one ask, whose file the other ask's take holds, lands in one update with the other ask's original.
- `overlay/src/frames.test.ts`: chosen take and Original per run, `showingOf` for an old state, `coverNote`, and strong marks with two shown runs.
- `overlay/dev/fake-server.test.ts`: the fake shows one take per ask, with `covered` and `POST show { run }`.
- `overlay/dev/overlay.test.ts`, "two asks that show a take each (T-019)": the take bar's per-ask state and the cover note; Original for one ask in the take bar and on each frame's bar; a keep that leaves the other ask's take; the Alt view's version menu; the export's default.
- e2e `test/e2e/showing.test.ts` in real Chrome: two asks on files of the heading and of the form's button, the second queued; both changes show at once; Original on each frame's bar switches its own ask only; nothing reaches the disk; no console error.

### Rough edges

- A new ask builds on the take shown last, not on every shown take. If the person shows ask 1's take on a card and ask 2's take on a chart, then asks about the card, the new take builds on ask 2's take, so it holds the chart change and covers ask 1's card file. The README says so. A base made of every shown take needs a merge; a later ticket could pick the base from the selected element instead.
- When an ask refines another ask's take, the refining take holds the base's files too. Both show, and the refining take covers the base in every file, so the base's Original changes nothing in view. The cover note says why.
- When two shown takes change one file, the page renders the older take's other files with the newer take's version of the shared file. These may not fit, as with a component and its styles. Showing the original for one of the asks fixes it.
- A keep of one ask can make another ask's shown take stale when they share a file, and that ask then shows the original. "Ask again" redoes it on the new code; there is no rebase.
- The Alt view's version menu: Original shows the original only for the newest run of the group that shows a take. When an older run of the group shows a take too, its version shows next, and Original needs a second press.
- An Onsite from before T-019 reading a log written after it treats each `shown { take, run }` as one take for the app.
- There is no control that shows the original for every ask at once in the overlay; each ask has its own Original. The route still takes `POST show { take: "" }`.
