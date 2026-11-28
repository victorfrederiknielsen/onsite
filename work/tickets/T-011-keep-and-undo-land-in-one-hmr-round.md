---
id: T-011
title: The files that a keep or an undo writes land in one HMR round
status: backlog
owner: unassigned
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

- [ ] While the core writes a keep's or an undo's files (between `changing` and `changed`), the plugin holds the watcher's updates for those files and sends them as one round, as a switch does.
- [ ] The real-server test checks that the undo of a two-file keep is one `update` message, on Vite 6 and the latest.

## Notes

### What changed

### Tests

### Rough edges
