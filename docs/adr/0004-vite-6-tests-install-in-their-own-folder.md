# 0004. The Vite 6 test run installs in its own folder, through the plugin's postinstall

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** the lead (T-007), while the person was away and asked for the open tickets to be worked.

## Context

Onsite supports Vite 6 and Vite 8, and a test starts a real dev server on each. Vite 8 is the workspace's own. Vite 6 needs a second copy, with its React plugin, which imports "vite" and must get Vite 6.

Options tried in T-005:

- **An npm alias in the workspace** (`vite6@npm:vite@6`). An incremental `npm i` once linked `node_modules/.bin/vite` to Vite 6, so `npx vite` and the example app's dev server ran the wrong Vite.
- **A `file:` package** for Vite 6. npm placed its dependencies in the wrong folders of the workspace.
- **A folder of its own** (`packages/vite/test/vite6`, with its own lockfile), installed by `packages/vite`'s postinstall (`scripts/vite6.mjs`). This one works.

## Decision

Keep the folder of its own:

- The root `npm ci` runs the postinstall, which runs `npm ci` in `packages/vite/test/vite6` only when its `node_modules` is missing or older than its lockfile.
- A failure there (such as no network) does not fail the root install. The Vite 6 test run is then left out with a warning, and every other test runs.
- `node_modules/.bin/vite` at the root stays the workspace's Vite. Checked on 2026-11-29: `npx vite --version` reports 8.4.0 after `npm ci`.
- The published package never runs the postinstall: the packed manifest has no scripts (T-006).

## Consequences

- A second lockfile to update when Vite 6 or its React plugin moves. Update it with `npm i` inside `packages/vite/test/vite6`.
- The first root install needs the network for that folder too.
- A CI cache must include `packages/vite/test/vite6/node_modules`.
- We give up one-step installs for a test setup that never touches the root `vite` bin. If npm fixes alias bins, move Vite 6 back into the workspace and drop the postinstall.
