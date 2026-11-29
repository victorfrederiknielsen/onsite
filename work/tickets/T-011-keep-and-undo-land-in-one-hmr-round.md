---
id: T-011
title: The files that a keep or an undo writes land in one HMR round
status: done
owner: agent (worktree-agent-aaa2477425ca1397a)
adr: 0001
---

## Why

Found in the T-005 real run. A switch of two files is one HMR update (`hmr update /src/components/ProjectCard.tsx, /src/styles.css`). The files that Keep and Undo write to disk are not: Vite's watcher sees each file on its own, so the dev server sent two updates in the same millisecond:

```
11:03:23 PM [vite] (client) hmr update /src/components/ProjectCard.tsx
11:03:23 PM [vite] (client) hmr update /src/styles.css
```

For Keep this changes nothing in view, since the page already showed the take. For Undo of a keep, the page can render the restored component with the take's styles for a moment: a mix of two versions, which the one-round switch exists to prevent.

## Owns

`packages/vite/src/plugin.ts`.

## Done when

- [x] While the core writes a keep's or an undo's files (between `changing` and `changed`), the plugin holds the watcher's updates for those files and sends them as one round, as a switch does.
- [x] The real-server test checks that the undo of a two-file keep is one `update` message, on Vite 6 and the latest.

## Notes

### What changed

- **Contracts** (types only): two `CoreEvent`s. `{ type: "writing"; change; files }` comes after `changing` is logged and before the first file is written. `{ type: "written"; change }` comes after the last file, also when a write failed.
- **Core** (`core.ts`): `apply()` sends `writing` and `written` around a keep's or an undo's writes, when the change has files (a skip has none). `written` comes after `changed` and the stale check, so a shown take that the change made stale (T-014) joins the same round. Recovery of an unfinished change (`settle`) sends them too.
- **Plugin** (`plugin.ts`): on `writing`, the plugin holds the change's files. Its `hotUpdate` hook answers Vite's update for a held file with no modules, so Vite sends nothing, and notes the file. On `written`, the plugin waits until the watcher has reported every file, at most `batchWait` (1 s), then sends all of them in one round through the same path as a switch. A switch that comes during the hold, such as a keep while another take shows, joins that round.

### Tests

- `packages/core/src/core.test.ts`: the order of `writing`, `shown` and `written` for a keep and an undo, with the disk before and after; no `writing` for a skip; `written` also when a write fails.
- `packages/vite/src/server.test.ts`, on Vite 6 and the latest: the undo of a four-file keep (the card, the style, the app and a new note) is one `update` message, and so is the keep again. Without the hold, the same test sees three or four updates.

### Rough edges

- The round waits for the watcher's reports, at most 1 s. A report that comes later gets its own update, with the same contents, so nothing mixes, but the page gets two updates.
- A recovery that finishes only some files of a change waits the full second for the files that it did not write.
