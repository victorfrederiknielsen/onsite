---

id: T-001
title: The core holds the log, takes, keep, skip, undo and recovery, and builds the changes view and the export
status: next
owner: agent "core" (streams A and E-export of the bootstrap prompt)
adr: 0001
---

## Why

The bootstrap prompt, streams A and E: port Loupe's `internal/inapp` to TypeScript, as the Onsite server's brain in the dev server's process; and build the changes-view data and the export prompt (Loupe T-198).

## Owns

`packages/core/` except `src/contracts.ts`. `src/export/` holds the changes view, the diff and the export.

## Read first

Loupe is at `LOUPE=/Users/victornielsen/Documents/designthingy`.

- `$LOUPE/docs/adr/0062-*.md`, `$LOUPE/work/tickets/T-195-*.md`, `T-196-*.md`, `T-198-*.md`.
- `$LOUPE/internal/inapp/*.go` (scope, tools, service, thread fold) and their tests. Port the tests too.
- `$LOUPE/internal/api/inapp.go`: the behaviour of each route (ask, stop, show, keep, skip, undo, recovery).
- `packages/core/src/contracts.ts`: `OnsiteCore`, `CoreOptions`, `CoreEvent`, `Scope`, `Workspace`, `LogPayloads`, `ThreadState`, `ChangesView`, `DiffResponse`, `ExportRequest`.

## Done when

- [ ] `createCore(opts: CoreOptions): Promise<OnsiteCore>` is exported from `@onsite/core`, with every method of `OnsiteCore`.
- [ ] **The log.** `.onsite/log.jsonl`: append one `LogEvent` per line and fsync; read and fold at start; a torn last line (a crash mid-append) is dropped, not fatal. On first run, add `.onsite/` to the root `.gitignore` when the root has one and it lacks the line; else log one console line that tells the person.
- [ ] **The fold** gives `ThreadState` exactly as Loupe's `Fold` does (entries, steps on the person's entry, takes numbered across the thread, "Take N" in replies renumbered, stopped texts, kept/skipped/aside, undo restoring states, shown take only when open, running run), plus comments and `resolved`.
- [ ] **Scope** (`Scope` in contracts) as Loupe's `scope.go`, for several source folders: refuse absolute paths, `..`, hidden files, symbolic links that leave the scope, non-source types, and files over `MAX_FILE`. `readable` also allows `AGENTS.md`, `CLAUDE.md` and other `.md` files in the root outside `node_modules` and hidden folders. `rulesFor` returns `AGENTS.md` and `CLAUDE.md` in the root and in each folder down to each file.
- [ ] **Workspace** (`Workspace` in contracts) as Loupe's `Workspace` in `tools.go`: writes go into takes in memory and are logged (`wrote`) before they land; reads log a `step`; reads see the take, then the disk; a base take is copied into each take; `MAX_CALLS` is enforced; `edit` needs `old` to occur exactly once. Each write returns its changed lines.
- [ ] **Runs.** `ask` starts a run and answers at once with its ID; one run at a time (`busy`). The core builds `AgentAsk` (with `rules` from `scope.rulesFor` on the selected files and the comments sent), the tools with `opts.makeTools(ws)`, and calls `opts.agent.run`. It sends `CoreEvent`s: `state` after every logged event, `text` as the reply grows, `wrote` per write, `shown` per change of the shown take. It holds the reply so far in `ThreadState.live`. `stop` aborts the signal; the run ends with `took` and `stopped`. `RUN_TIMEOUT_MS` ends a run as a failure.
- [ ] **Shown take.** The first write into take 1 shows it (`shown`, reason "run"), but only when the person has not shown another take since the ask (fixes a T-196 rough edge). When take 1 gets no write, the run's end shows its first take. A run that fails after its first write shows the original again and keeps its takes open (fixes a T-196 rough edge).
- [ ] **Keep, Skip, Undo** as Loupe's `service.go`: write-ahead (`changing`, then each file through a temporary file `<dir>/.<name>${TMP_MARK}<random>` and a rename, then `changed`). Keep refuses with `moved` when a file on disk is not as the take found it. Keep sets other open takes aside and emits `shown` with reason "keep" **before** it writes any file. Skip writes nothing. Undo takes only the newest keep or skip that no undo undid (`not_newest`), and refuses when the files are not as the change left them.
- [ ] **Recovery** at start: a run with no outcome gets `failed` with "Onsite stopped during this run."; a keep or undo with no end is finished from the log: a file that is as before gets its new contents, a file changed by hand is left and named in the `changed` note. A keep that fails halfway on a disk error is finished on the next request, not only at the next start (fixes a T-195 rough edge).
- [ ] **Comments.** `comment` logs a `comment` with the shown take; `resolve` logs `resolved`. Both survive a restart.
- [ ] **Changes view** (`src/export/`): every file the open takes change, grouped by kind (pages: under a `pages/`, `routes/` or `app/` folder; components: other `.tsx`/`.jsx`; styles: `.css`, `.scss`, `.less`; other). Each row: the takes that touch it with lines added and removed against disk, the components it changed (the stamped elements' `data-onsite-comp` on the changed lines: parse with `@babel/parser`, which `packages/vite` already depends on, or a light scan; ask the lead before adding it here), and its open comments.
- [ ] **Diff**: a unified diff of a take's file against disk, with counts. Write a small line diff (Myers or LCS); no new dependency.
- [ ] **Export** (Loupe T-198): one Markdown prompt from the chosen takes and comments, with these sections: what the person asked, in order, with each ask's page snapshot and selected components' props; each take's summary (the reply); every changed file with its diff against the disk version the take started from; the comments with their elements and source lines; and instructions to build it properly: follow the repository's own rules (name the `AGENTS.md`, `CLAUDE.md` and docs found, without copying their text), use the app's own component library, respect its import rules, run its lint, type check and tests, keep it simple, mark sample data as sample, and treat the diffs as a design reference, not as final code. Every untrusted part is fenced with `fence()`. The export holds no secret (no API key, no environment variable values, no absolute home paths). `save` writes it to `.onsite/exports/<filename>`.
- [ ] **Prefs** in `.onsite/prefs.json`, default `{ scheme: "auto" }`.
- [ ] Tests, offline with `FakeAgent` from `@onsite/agent` (or a local script) and a temp folder: the fold (port Loupe's thread tests), scope, workspace, a full run, stop keeps the written files, busy, shown-take rules, keep/skip/undo, refusals, every crash case (a crash after N writes keeps them and the next start fails the run; a started keep is finished at start; an atomic write keeps the old file when the rename never happens; a torn last log line), comments, the changes view's grouping and counts, the diff, the export's sections, its fences and that it holds no secret.

## Notes

- Tools need a `makeTools` (in `CoreOptions`). The real one is `createTools` in `@onsite/agent` (T-002). In core's tests, build a small local tool set over the workspace, or import `FakeAgent` only.
- Keep runtime dependencies at zero if you can. Ask the lead before adding one.
- Known limits to keep and write down: each write logs the take's whole file; a take cannot delete a file.

### What changed

### Tests

### Rough edges
