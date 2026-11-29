---
id: T-014
title: A take whose files changed on disk is marked stale, and the app shows the original instead of breaking
status: done
owner: agent (worktree-agent-aaa2477425ca1397a)
adr: 0001, 0005
---

## Why

Seen on 2026-11-29 after the playground merge: the person had Take 8 showing from earlier testing. The merge rewrote `examples/react-app/src`, and Vite restarted. Onsite went on serving Take 8's old `Invoices.tsx` over the new app. The page crashed in `<Invoices>` with "Cannot read properties of undefined (reading 'query')". The person asked for this ticket.

The cause: a take serves its whole files, made from the disk version its run first touched (`FileChange.before`). When a file changes on disk outside Onsite, the take no longer fits the code around it. That happens with a git pull, merge or checkout, a reset, a hand edit, or another tool. Keep already refuses such a take (`moved`), but showing it does not. It is the same root as T-195's known limit: "while a take shows, a hand edit to the same file does not show".

## Done when

- [x] **Stale.** A take is stale when the disk version of any of its files differs from that file's `before`: a changed file, a deleted file, or an added file that now exists. The core checks this at start, before it serves the shown take. It checks again when Vite's watcher reports a change to a file that any open take holds.
- [x] **The shown take goes stale:** the app shows the original at once, in one HMR round, with reason `stale`. A new `CoreEvent` reason, or `show`, is the lead's call. The core logs `shown ""`, so a restart does not serve it again. The page never renders a stale take, also not for one frame at start.
- [x] **State.** `TakeView` gets `stale?: string[]`, the root-relative paths that moved (a contract change; ask the lead). The fold computes it from the disk, not from the log, so it is current.
- [x] **The overlay** says why, once, as a toast: "Take 8 was made on an older version of Invoices.tsx, so Onsite shows the original." A stale take appears muted in the take bar, the frame bar and the ⌥ view, with "Older code" in its tooltip. (Done in the take bar and the frame bar. The ⌥ view waits for `layer.ts`; see Rough edges.)
  - Showing a stale take asks first: "This take was made on older code and may break the page. Show it anyway?"
  - Skip works as always. Keep stays refused with the existing `moved` message.
- [x] **Hand edits show.** While a take shows, an edit on disk to a file it holds is not hidden any more: the take goes stale, the original (with the edit) shows, and the toast says so. This closes T-195's known limit.
- [x] **Refine instead of losing work.** On a stale take, "Ask again on the new code" in the take's menu starts a new run. It uses the stale take's asks as the message and the current disk as its base. No automatic merge of the take into the new code: that is a later ticket if needed.
- [x] **Reset** (`npm run reset`, Reset playground) already clears `.onsite/`. No change is needed, but a test proves that a restart after a reset serves nothing stale.
- [x] **Tests**, offline:
  - each kind of drift makes a take stale (changed, deleted, newly existing);
  - a shown take that goes stale at start is never served;
  - a watcher change to a held file makes the shown take fall back in one HMR round, with no `full-reload`;
  - the toast and the muted states, and the confirm before showing a stale take;
  - keep still refuses;
  - "Ask again" starts from the current disk.

  One e2e test in real Chrome: show a take, change its file on disk, and check that the page shows the original with no error in the console.

## Notes

- Repro on 2026-11-29: `shown: 're6137266-1'` (Take 8), the playground merge, the Vite restart, then the crash. The lead switched to the original with `POST show {take: ""}` to recover.
- The design is in ADR 0005.

### What changed

- **Contracts** (types only): `TakeView.stale?: string[]`; the `shown` event's reason `"stale"`; `OnsiteCore.diskChanged(paths)` and `OnsiteCore.again(take)`; the route `"POST again": { req: TakeRequest; res: AskResponse }`.
- **Core** (`core.ts`): `checkStale()` reads the disk for every open take and keeps the stale paths in memory. It runs at start (after recovery, before `createCore` returns, so before the plugin serves anything), after each keep, skip and undo, after each run, after recovery of an unfinished change, and on `diskChanged`. A stale shown take gives way to the original: the core logs `shown ""` with reason `stale`. At start that happens always; later only when one of the changed paths is the shown take's, so a person who chose "Show it anyway" keeps the take until a file of it changes again. `diskChanged` returns at once when no open take holds the path. The run's end never shows a stale take by itself. `again(take)` starts a run (or queues it) with the take's asks, oldest first through its `base` chain, the take's run's page context, one take, and no base. The ask logic moved into `submit()`, which both `ask` and `again` use.
- **Fold** (`fold.ts`): `state()` and `takeViews()` take the stale map and put `stale` on open take views.
- **Plugin** (`plugin.ts`, `routes.ts`): a `watchChange` hook calls `core.diskChanged` for each changed file in the source folders, once per file across Vite's environments, and skips the plugin's own change events. Vite waits for this hook before its HMR update. When the core answers with reason `stale`, the plugin stops serving the take and joins the take's files to Vite's update of the changed file (`joinChange`), so the original lands in one `update` message. The `POST again` route.
- **Overlay**: a stale take is muted (`.seg button.stale`) in the take switch, which the panel's take bar and the frame's bar share, with "Older code" in its tooltip and label. Showing it asks with the browser's `confirm`. When the chosen take is stale, the switch gets an "Ask again" button (title "Ask again on the new code. …"). A toast says why once when the shown take gives way; after a reload it compares with the take that this tab showed before (in `sessionStorage`), so a dev-server restart also says why. The copy is in `words.ts`. The fake server answers `POST again`.
- **Tests, not product**: `test/e2e/frame.test.ts` had a race that failed on a busy machine, on the base commit too: the test set the next script before the agent had read the first one. It now waits for the first run's write first.

### Tests

- `packages/core/src/stale.test.ts`: changed, deleted and newly existing files; a change to a file that no take holds; a take that went stale while Onsite was off is never served at start, and the log says so; "show anyway" holds until a file of the take changes again; keep refuses with `moved`, skip works; an undo makes a take made after the keep stale; Ask again uses the asks of the take and its base, the original page context, and the disk as its base; a restart after a reset serves nothing.
- `packages/vite/src/server.test.ts`, on Vite 6 and the latest: a hand edit to a file of a two-file shown take gives one `update` with both files, no `full-reload`, the disk's card and the original style.
- `packages/overlay/dev/overlay.test.ts`, "a stale take": the toast once; the toast after a reload; no toast when the person shows the original; the muted state with "Older code", the question before it shows (no, then yes), and Ask again.
- e2e `test/e2e/stale.test.ts` in real Chrome: a take shows, its file changes on disk, the page shows the original with the edit, the toast says why, nothing reloads, and the console has no error.

### Rough edges

- The ⌥ view's version menu does not mute a stale take yet: it lives in `packages/overlay/src/layer.ts`, which another agent edits now. The take switch in the panel and in the frame's bar does mute it.
- There is no take menu, so "Ask again" is a button in the take switch, shown when the chosen take is stale.
- The question uses the browser's own `confirm` dialog, not an Onsite dialog.
- When two files of the shown take change in the same moment (a git pull), Vite may send the first file's update before the core answers for the other file. The page then renders the first new file with the take's other files for a moment. Each file always comes from disk once the take gives way.
- A change that Vite's watcher misses (`server.watch: null`) is found only at the next start, keep, skip, undo or run.
