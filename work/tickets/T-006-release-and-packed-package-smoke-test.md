---
id: T-006
title: A release step packs @onsite/vite and proves the tarball in a clean app
status: done
owner: lead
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

- [x] One command (such as `npm run release:pack -w packages/vite`) builds, writes the published manifest without the workspace-only fields, packs, and always restores the workspace manifest, also on failure.
- [x] A smoke test installs the tarball into a temporary Vite and React app (offline, from the local tarball and the workspace's npm cache), starts the dev server, and checks the overlay, a route and a stamp.
- [x] Tests in `npm run check`, offline, or a separate `npm run check:pack` the lead runs before a publish.

## Notes

### What changed

### Tests

### Rough edges

### What changed

- `packages/vite/src/release.ts`: `publishedManifest` (exports point at dist/; no scripts, no devDependencies; `private` stays) and `packedFiles`.
- `packages/vite/scripts/pack.mjs` (`npm run release:pack`): builds, writes the published manifest and the files into `packages/vite/.pack/stage`, and packs there. The workspace's package.json never changes, so nothing needs a restore. `scripts/manifest.mjs` and the `postpack` step are gone.
- The workspace `prepack` runs `pack.mjs --guard`: a plain `npm pack` in `packages/vite` stops with a pointer to `release:pack`.
- `packages/vite/scripts/smoke.mjs` (`npm run check:pack`): packs, makes a Vite and React app in a temp folder, installs the tarball with `npm install --offline`, starts the dev server, and checks the overlay script tag, the overlay bundle, a stamp in the JSX and `GET /__onsite/state`. About 7 s.
- The tarball holds `dist/index.mjs`, `dist/index.d.mts`, `dist/overlay.js`, `LICENSE` and the repository's `README.md`.

### Tests

- `packages/vite/src/release.test.ts`: the published manifest, the workspace manifest untouched, the packed files.
- `npm run check:pack` is separate from `npm run check`: it builds and installs, which is slow for every commit. The lead runs it before a publish.

### Rough edges

- `private: true` stays in the packed manifest on purpose. The publish step, when the person asks for one, must remove it and set a version.
- The smoke test needs the dependencies in the npm cache. A fresh machine with an empty cache needs one online `npm ci` first.
