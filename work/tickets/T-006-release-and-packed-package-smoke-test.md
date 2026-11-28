---
id: T-006
title: A release step packs @onsite/vite and proves the tarball in a clean app
status: backlog
owner: unassigned
adr: 0001
---

## Why

Found in T-005. npm cannot override `exports` at publish time, so `packages/vite` swaps its manifest in `prepack` and back in `postpack` (`scripts/manifest.mjs`). It works, but:

- If `npm pack` stops between the two steps, `package.json` keeps the published form and a `package.json.workspace` copy is left behind.
- The packed manifest still lists the workspace's devDependencies (`@onsite/*`, the React Compiler packages, tsdown). npm ignores them on install, but they are noise.
- Nothing installs the tarball in a fresh app and runs it, so a missing file or an external that should be bundled shows only after a publish.

## Owns

`packages/vite/` (scripts and package.json), a new `test/pack/` if needed.

## Done when

- [ ] One command (such as `npm run release:pack -w packages/vite`) builds, writes the published manifest without the workspace-only fields, packs, and always restores the workspace manifest, also on failure.
- [ ] A smoke test installs the tarball into a temporary Vite and React app (offline, from the local tarball and the workspace's npm cache), starts the dev server, and checks the overlay, a route and a stamp.
- [ ] Tests in `npm run check`, offline, or a separate `npm run check:pack` the lead runs before a publish.

## Notes

### What changed

### Tests

### Rough edges
