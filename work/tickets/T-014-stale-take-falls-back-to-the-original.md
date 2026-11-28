---
id: T-014
title: A take whose files changed on disk is marked stale, and the app shows the original instead of breaking
status: next
owner: unassigned
adr: 0001
---

## Why

Seen on 2026-11-29 after the playground merge: the person had Take 8 showing from earlier testing. The merge rewrote `examples/react-app/src`, and Vite restarted. Onsite went on serving Take 8's old `Invoices.tsx` over the new app. The page crashed in `<Invoices>` with "Cannot read properties of undefined (reading 'query')". The person asked for this ticket.

The cause: a take serves its whole files, made from the disk version its run first touched (`FileChange.before`). When a file changes on disk outside Onsite, the take no longer fits the code around it. That happens with a git pull, merge or checkout, a reset, a hand edit, or another tool. Keep already refuses such a take (`moved`), but showing it does not. It is the same root as T-195's known limit: "while a take shows, a hand edit to the same file does not show".

## Done when

- [ ] **Stale.** A take is stale when the disk version of any of its files differs from that file's `before`: a changed file, a deleted file, or an added file that now exists. The core checks this at start, before it serves the shown take. It checks again when Vite's watcher reports a change to a file that any open take holds.
- [ ] **The shown take goes stale:** the app shows the original at once, in one HMR round, with reason `stale`. A new `CoreEvent` reason, or `show`, is the lead's call. The core logs `shown ""`, so a restart does not serve it again. The page never renders a stale take, also not for one frame at start.
- [ ] **State.** `TakeView` gets `stale?: string[]`, the root-relative paths that moved (a contract change; ask the lead). The fold computes it from the disk, not from the log, so it is current.
- [ ] **The overlay** says why, once, as a toast: "Take 8 was made on an older version of Invoices.tsx, so Onsite shows the original." A stale take appears muted in the take bar, the frame bar and the ⌥ view, with "Older code" in its tooltip.
  - Showing a stale take asks first: "This take was made on older code and may break the page. Show it anyway?"
  - Skip works as always. Keep stays refused with the existing `moved` message.
- [ ] **Hand edits show.** While a take shows, an edit on disk to a file it holds is not hidden any more: the take goes stale, the original (with the edit) shows, and the toast says so. This closes T-195's known limit.
- [ ] **Refine instead of losing work.** On a stale take, "Ask again on the new code" in the take's menu starts a new run. It uses the stale take's asks as the message and the current disk as its base. No automatic merge of the take into the new code: that is a later ticket if needed.
- [ ] **Reset** (`npm run reset`, Reset playground) already clears `.onsite/`. No change is needed, but a test proves that a restart after a reset serves nothing stale.
- [ ] **Tests**, offline:
  - each kind of drift makes a take stale (changed, deleted, newly existing);
  - a shown take that goes stale at start is never served;
  - a watcher change to a held file makes the shown take fall back in one HMR round, with no `full-reload`;
  - the toast and the muted states, and the confirm before showing a stale take;
  - keep still refuses;
  - "Ask again" starts from the current disk.

  One e2e test in real Chrome: show a take, change its file on disk, and check that the page shows the original with no error in the console.

## Notes

- Repro on 2026-11-29: `shown: 're6137266-1'` (Take 8), the playground merge, the Vite restart, then the crash. The lead switched to the original with `POST show {take: ""}` to recover.
