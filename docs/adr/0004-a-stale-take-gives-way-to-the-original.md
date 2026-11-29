# 0004. A take whose files changed on disk gives way to the original

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** the person (T-014: "the app shows the original instead of breaking"); the lead for the contract.

## Context

A take serves whole files, made from the disk version that its run first read (`FileChange.before`). When a file changes on disk outside Onsite (a git pull, a merge, a reset, a hand edit), the take no longer fits the code around it. Onsite went on serving it, and the page crashed. Keep already refused such a take with `moved`; showing it did not.

The options were: serve the take anyway, merge the take into the new code, or stop serving it and show the original.

## Decision

- A take is **stale** when the disk version of one of its files is not its `before`: a changed file, a deleted file, or an added file that now exists. The core reads the disk for this, so `TakeView.stale` is current.
- The core checks at start, before the plugin serves a module. It checks again after each keep, skip, undo and run, and when Vite's watcher reports a change to a file that an open take holds (`OnsiteCore.diskChanged`, from the plugin's `watchChange` hook).
- A stale shown take gives way to the original: the core logs `shown ""` and sends `shown` with reason `stale`. The plugin answers in one HMR round. Vite waits for `watchChange` before its own update, so the take's other files join the update of the changed file.
- The person may still show a stale take after a question. The core keeps it shown until a file of it changes again.
- No automatic merge. "Ask again" (`POST again`) starts a new run with the take's asks on the code on disk.

## Consequences

- The page never renders a take on top of code it was not made for, also not after a restart.
- A hand edit to a file of the shown take now shows (it closes T-195's known limit), at the cost of the take going stale.
- A change that Vite's watcher misses (a disabled watcher) is found only at the next start, keep, skip, undo or run.
- Work in a stale take is not lost: it stays open, and Ask again redoes it on the new code. A merge is a later ticket if it is needed.
