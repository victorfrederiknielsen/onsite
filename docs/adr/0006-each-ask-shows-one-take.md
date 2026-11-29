# 0006. Each ask shows one of its takes, and the app serves them together

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** the person (T-019, found with the queue: "With two asks on different elements, the person wants to see both changes at once"); the lead for the contract.

## Context

The log held one shown take for the whole app (`shown { take }`, `ThreadState.shown`). With the queue (T-016), a person often has two asks on different elements. Showing a take of one ask showed the original for the other, so the person never saw both changes together.

The questions were: how the log says which ask a switch is for, without changing what old logs show; how to serve two takes that change one file; and what a keep does to the other asks.

Options for the log:

1. Read today's `shown { take }` as "show this take for its run". Simple, but an old log that showed take A of ask 1 and then take B of ask 2 would now fold to both shown. Old logs would show more than they did.
2. Add a new event type. Clear, but the fold, the core and the recovery would carry two events for one idea.
3. Add an optional `run` to `shown`. With `run`, the switch is for that run only. Without it, the event keeps its old meaning.

Options for one file in two shown takes: merge the two versions, refuse to show the second take, or let one take win the file.

## Decision

- **The log.** `shown { take, run }` switches one run: `take` shows for `run`, and `take: ""` is the original for that run only. `shown { take }` without `run` keeps its meaning from before T-019: that take, and the original for every other run; `take: ""` is the original for every run. The core writes `run` on every switch it makes for one run. So old logs fold to what they showed, and a new log needs no new event type.
- **The fold** keeps one raw shown take per run, in the order of the switches. A take that is not open counts as the original.
- **The state.** `ThreadState.showing` lists the shown takes in run order. `ThreadState.shown` stays: it is the open take shown last. Old overlays, the composer's default base and many callers read it.
- **Serving.** The plugin serves the files of every shown take together, in run order. When two shown takes hold one file, the newer run's take wins it, also when it deletes the file. `TakeView.covered` lists the files of a shown take that a newer shown take holds, with that take's ID, so the overlay can say "Ask 2 holds styles.css". No merge: a merge of two agents' edits can break the page, and a stale take (ADR 0005) already gives way instead of merging.
- **HMR.** The plugin compares the files it served before and after a switch, and updates only the files whose served content changed. A switch of one run leaves the files of the other runs. A stale switch of more than one run joins one HMR round. The `shown` core event carries `showing` and `before`, so the plugin can tell which take a keep ends.
- **Per run.** The auto-show of a run's take 1, a failed run's switch to the original, a stale take's switch to the original and the Original toggle act on that run only. A person's switch stops a run's auto-show only when it is for that run.
- **Keep.** A keep sets aside the other takes of the kept take's run, and of the runs whose takes it refined (its `base` chain): the keep answers those asks. Takes of other asks stay open and shown. A take of another ask that holds a kept file goes stale by the rules of ADR 0005, and its run shows the original in the same HMR round as the keep (T-011).
- **Comments** record the shown take that serves the element's file, else the take shown last.

## Consequences

- Two asks on different elements show together, and each has its own Original. The person can compare each ask with the code on disk without hiding the other.
- Old logs fold to the same visible result. A log written after T-019 has `run` on its switches; an Onsite from before T-019 would read them as one take for the app.
- When two asks change one file, only the newer ask's version of that file shows. The older ask's other files still show, and its bar says which ask holds the file. A page can then render the older take's files with the newer take's version of the shared file, which may not fit; showing the original for the newer ask fixes it.
- A new ask still builds on one take: the one shown last. It does not carry the other asks' shown takes, so its take can cover an older ask's file. A base made of every shown take would need a merge. (ADR 0007 picks the take that serves the selected elements instead of the take shown last.)
- A keep no longer clears the other asks' takes, so the switcher keeps more open takes after a keep.
