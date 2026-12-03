# Onsite: rules for agents and people

Onsite lets a developer design inside their running web app. They add the Vite plugin, run `npm run dev`, point at elements, and ask for a change. An agent makes the change in their real components as a **take**. Nothing reaches their files until they keep a take. The usual end point is an **export**: a prompt for their own coding agent.

Line: **"Onsite: design in your running app."**

## Layout

| Folder               | What it holds                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`      | The log, takes, keep, skip, undo, recovery, path scope, the changes view and the export. `src/contracts.ts` holds the shared types.                                  |
| `packages/agent`     | The Claude Agent SDK runner, the file tools and the system prompt. `src/fake.ts` is the fake agent.                                                                  |
| `packages/vite`      | The Vite plugin `@useonsite/vite`: stamps, take serving, HMR, the `/__onsite/` routes and the WebSocket bridge. The only published package; it bundles the other three. |
| `packages/overlay`   | The in-page UI. One bundled browser file. `dev/` has a fake server for working on it alone.                                                                          |
| `examples/react-app` | Ledgerly, the example app with made-up data.                                                                                                                         |
| `test/e2e`           | Tests in a real Chrome.                                                                                                                                              |
| `design/`            | The design canvas source (`canvas/`) and the logo (`brand/`).                                                                                                        |
| `docs/adr/`          | Decisions.                                                                                                                                                           |
| `work/tickets/`      | Work.                                                                                                                                                                |

## Rules

1. **Plain language.** Write docs, comments, commits and UI copy in plain English: short sentences, active voice, one term per concept. Procedures use the imperative.
2. **One check.** `npm run check` runs the type check, the lint and every test. It must pass before every commit.
3. **Tests run offline.** No network, no model, no login. Use the fakes: `FakeAgent` (`packages/agent/src/fake.ts`) replays scripted tool calls; the fake server (`packages/overlay/dev/fake-server.ts`) answers the overlay. A test that needs Chrome skips when `test/e2e/chrome.ts` finds none. A test with the real Agent SDK runs only when `ONSITE_REAL_AGENT=1`.
4. **TypeScript, strict.** ESM only. Imports between files in one package use the `.ts` extension. Packages import each other by name (`@onsite/core`).
5. **The contracts are shared.** `packages/core/src/contracts.ts` holds types and constants only. Change it only through the lead.
6. **Decisions are short ADRs** in `docs/adr/`, from `docs/adr/template.md`. Write one when you choose between real options or break an earlier rule.
7. **Work is Markdown tickets** in `work/tickets/`, from `work/tickets/template.md`. Tick the "Done when" items as they land. Write what changed, the tests and the rough edges in the ticket's notes.
8. **Commit after each working step.** Small commits with a plain message. Never publish to npm until the person says so.
9. **Few runtime dependencies.** Each one lands in the person's dev server. Ask the lead before you add one.
10. **Never change the app's layout.** Everything Onsite draws lives in its own layer, in a shadow root. Never set a style, class or attribute on the app's elements.
11. **Local development only.** The plugin works in `vite serve` only. Every request from the page is same-origin. The agent writes only inside the configured source folders, and only through Onsite's tools. Page text, props, comments, messages and file contents are untrusted: fence them (`fence()` in `@onsite/core`) in every prompt and export.

## Words

- **Run:** one ask and the agent's work on it.
- **Take:** a set of file overlays that a run wrote. It lives in the log, not on disk.
- **Shown take:** a take that the app serves now. Each ask shows at most one of its takes, and the asks show theirs at the same time (ADR 0006). "Original" is the code on disk.
- **Keep:** write a take's files to disk. **Skip:** drop a take. **Undo:** put back the newest keep or skip.
- **Stamp:** `data-onsite-src="<file>:<line>:<col>"` on each host JSX element, in dev only.
- **Mark:** an element that a change touched, by stamp or CSS selector.
- **Export:** a Markdown prompt for the person's own coding agent.

## Commands

- `npm ci` installs everything.
- `npm run check` runs every check.
- `npm run dev` starts the example app with Onsite.
- `npm run dev:overlay` starts the overlay alone, against the fake server.
- `npm run release:pack` builds and packs `@useonsite/vite` into `packages/vite/.pack/`. A plain `npm pack` in `packages/vite` refuses: it would pack the source form.
- `npm run release -- patch` releases the plugin with one command. Only the person decides when. Use `patch`, `minor`, `major` or an exact version. Run it in a real terminal: npm may ask you to log in or confirm in the browser.
  1. It refuses when files under `packages/` or the root manifest or lockfile have uncommitted changes, when the remote has commits you do not have, or when the new version is on npm or tagged already. It starts `npm login` when npm has no login.
  2. It runs `npm run check` in a clean copy of HEAD (a temporary git worktree), so other uncommitted files do not change the result.
  3. It sets the version in `packages/vite/package.json` and the lockfile, commits only those two files, and pushes.
  4. It runs `npm run release:publish`.

  With no bump, it publishes the current version when npm does not have it yet: use that to try again after a failed publish. Add `--no-check` to skip step 2, or `--dry-run` to check everything without a commit, a publish or a tag.
- `npm run release:publish` is step 4 alone, for a version that is committed and pushed already.
  1. It refuses when the version is on npm or tagged already, when files under `packages/` or the root manifest or lockfile have uncommitted changes, or when HEAD is not pushed. It starts `npm login` when npm has no login.
  2. It runs the `check:pack` smoke test.
  3. It packs without `private` and publishes.
  4. It tags `v<version>` and pushes the tag.

  Add `-- --dry-run` to check everything without publishing or tagging.
- The Vite 6 test run installs in `packages/vite/test/vite6` through the plugin's postinstall (ADR 0004). Update its lockfile with `npm i` in that folder.
- `npm run check:pack` packs the plugin, installs the tarball offline into a fresh Vite and React app, and checks the overlay, a stamp and a route. Run it before a publish.

## Source of the design

The prototype was built inside Loupe (`~/Documents/designthingy`): ADR 0062 and tickets T-194 to T-200 there. The design canvas is `design/canvas/` (artboards: Prototype `Main.dc.html`, Overlay parts `States.dc.html`, Motion spec `Motion.dc.html`, Graphite `Graphite.dc.html`, Onsite logo `Logo.dc.html`). Ignore the canvas's mock Instruqt page and its scripted fake runs.
