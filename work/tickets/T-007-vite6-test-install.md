---
id: T-007
title: The Vite 6 test setup installs without a nested npm call
status: backlog
owner: unassigned
adr: 0001
---

## Why

Found in T-005. Vite 6 as a workspace alias (`vite6@npm:vite@6`) could link `node_modules/.bin/vite` to Vite 6, and a `file:` package for it made npm place its dependencies wrongly. So Vite 6 and its React plugin now live in `packages/vite/test/vite6` with their own lockfile, and `packages/vite`'s postinstall (`scripts/vite6.mjs`) runs `npm ci` there.

The cost:

- A second lockfile to keep up to date.
- The first root install needs the network for that folder too; without it, the Vite 6 test run is left out with a warning.
- A nested npm call inside the root install: slower, and CI caches must include `packages/vite/test/vite6/node_modules`.

## Owns

`packages/vite/` (scripts, test/vite6, src/versions.ts), the root `package.json` only if the lead agrees.

## Done when

- [ ] The Vite 6 run installs with the root `npm ci` alone, or the lead decides the current setup is fine and documents it in AGENTS.md.
- [ ] `node_modules/.bin/vite` stays the latest Vite after `npm ci` and after `npm i`.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
