---
id: T-001
title: The core holds the log, takes, keep, skip, undo and recovery, and builds the changes view and the export
status: done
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

- [x] `createCore(opts: CoreOptions): Promise<OnsiteCore>` is exported from `@onsite/core`, with every method of `OnsiteCore`.
- [x] **The log.** `.onsite/log.jsonl`: append one `LogEvent` per line and fsync; read and fold at start; a torn last line (a crash mid-append) is dropped, not fatal. On first run, add `.onsite/` to the root `.gitignore` when the root has one and it lacks the line; else log one console line that tells the person.
- [x] **The fold** gives `ThreadState` exactly as Loupe's `Fold` does (entries, steps on the person's entry, takes numbered across the thread, "Take N" in replies renumbered, stopped texts, kept/skipped/aside, undo restoring states, shown take only when open, running run), plus comments and `resolved`.
- [x] **Scope** (`Scope` in contracts) as Loupe's `scope.go`, for several source folders: refuse absolute paths, `..`, hidden files, symbolic links that leave the scope, non-source types, and files over `MAX_FILE`. `readable` also allows `AGENTS.md`, `CLAUDE.md` and other `.md` files in the root outside `node_modules` and hidden folders. `rulesFor` returns `AGENTS.md` and `CLAUDE.md` in the root and in each folder down to each file.
- [x] **Workspace** (`Workspace` in contracts) as Loupe's `Workspace` in `tools.go`: writes go into takes in memory and are logged (`wrote`) before they land; reads log a `step`; reads see the take, then the disk; a base take is copied into each take; `MAX_CALLS` is enforced; `edit` needs `old` to occur exactly once. Each write returns its changed lines.
- [x] **Runs.** `ask` starts a run and answers at once with its ID; one run at a time (`busy`). The core builds `AgentAsk` (with `rules` from `scope.rulesFor` on the selected files and the comments sent), the tools with `opts.makeTools(ws)`, and calls `opts.agent.run`. It sends `CoreEvent`s: `state` after every logged event, `text` as the reply grows, `wrote` per write, `shown` per change of the shown take. It holds the reply so far in `ThreadState.live`. `stop` aborts the signal; the run ends with `took` and `stopped`. `RUN_TIMEOUT_MS` ends a run as a failure.
- [x] **Shown take.** The first write into take 1 shows it (`shown`, reason "run"), but only when the person has not shown another take since the ask (fixes a T-196 rough edge). When take 1 gets no write, the run's end shows its first take. A run that fails after its first write shows the original again and keeps its takes open (fixes a T-196 rough edge).
- [x] **Keep, Skip, Undo** as Loupe's `service.go`: write-ahead (`changing`, then each file through a temporary file `<dir>/.<name>${TMP_MARK}<random>` and a rename, then `changed`). Keep refuses with `moved` when a file on disk is not as the take found it. Keep sets other open takes aside and emits `shown` with reason "keep" **before** it writes any file. Skip writes nothing. Undo takes only the newest keep or skip that no undo undid (`not_newest`), and refuses when the files are not as the change left them.
- [x] **Recovery** at start: a run with no outcome gets `failed` with "Onsite stopped during this run."; a keep or undo with no end is finished from the log: a file that is as before gets its new contents, a file changed by hand is left and named in the `changed` note. A keep that fails halfway on a disk error is finished on the next request, not only at the next start (fixes a T-195 rough edge).
- [x] **Comments.** `comment` logs a `comment` with the shown take; `resolve` logs `resolved`. Both survive a restart.
- [x] **Changes view** (`src/export/`): every file the open takes change, grouped by kind (pages: under a `pages/`, `routes/` or `app/` folder; components: other `.tsx`/`.jsx`; styles: `.css`, `.scss`, `.less`; other). Each row: the takes that touch it with lines added and removed against disk, the components it changed (the stamped elements' `data-onsite-comp` on the changed lines: parse with `@babel/parser`, which `packages/vite` already depends on, or a light scan; ask the lead before adding it here), and its open comments.
- [x] **Diff**: a unified diff of a take's file against disk, with counts. Write a small line diff (Myers or LCS); no new dependency.
- [x] **Export** (Loupe T-198): one Markdown prompt from the chosen takes and comments, with these sections: what the person asked, in order, with each ask's page snapshot and selected components' props; each take's summary (the reply); every changed file with its diff against the disk version the take started from; the comments with their elements and source lines; and instructions to build it properly: follow the repository's own rules (name the `AGENTS.md`, `CLAUDE.md` and docs found, without copying their text), use the app's own component library, respect its import rules, run its lint, type check and tests, keep it simple, mark sample data as sample, and treat the diffs as a design reference, not as final code. Every untrusted part is fenced with `fence()`. The export holds no secret (no API key, no environment variable values, no absolute home paths). `save` writes it to `.onsite/exports/<filename>`.
- [x] **Prefs** in `.onsite/prefs.json`, default `{ scheme: "auto" }`.
- [x] Tests, offline with `FakeAgent` from `@onsite/agent` (or a local script) and a temp folder: the fold (port Loupe's thread tests), scope, workspace, a full run, stop keeps the written files, busy, shown-take rules, keep/skip/undo, refusals, every crash case (a crash after N writes keeps them and the next start fails the run; a started keep is finished at start; an atomic write keeps the old file when the rename never happens; a torn last log line), comments, the changes view's grouping and counts, the diff, the export's sections, its fences and that it holds no secret.

## Notes

- Tools need a `makeTools` (in `CoreOptions`). The real one is `createTools` in `@onsite/agent` (T-002). In core's tests, build a small local tool set over the workspace, or import `FakeAgent` only.
- Keep runtime dependencies at zero if you can. Ask the lead before adding one.
- Known limits to keep and write down: each write logs the take's whole file; a take cannot delete a file.

### What changed

- **`@onsite/core` exports** `createCore` and its options type `CreateCoreOptions` (the contract's `CoreOptions` plus `runTimeoutMs` and `stopGraceMs`, for tests). It also exports `createScope`, `STOPPED_REASON` and the line diff (`diffLines`, `splitLines`, `countLines`, `unifiedDiff`), which the plugin can reuse for the Alt view. No contract change and no new dependency.
- **Files.** `src/core.ts` (createCore), `src/log.ts` (the log), `src/fold.ts` (the fold), `src/scope.ts`, `src/workspace.ts`, `src/atomic.ts` (temporary file and rename), `src/prefs.ts`, `src/export/diff.ts` (Myers line diff), `src/export/changes.ts` (changes view and diff), `src/export/export.ts` (the export). `src/testkit.ts` holds test helpers and a small tool set over the workspace.
- **The log.** Appends are synchronous: write, then fsync. At open, a torn last line is dropped and cut from the file, so the next append starts on a clean line. A bad line in the middle is skipped with a warning. A failed append cuts the file back to its size before.
- **The fold** is incremental: `Fold.apply` takes one event, and `Fold.state()` gives a copy of `ThreadState`. File stats use the real line diff, not Loupe's set count. They are computed only when a state is read.
- **Runs.** `ask` validates, logs `asked` and answers at once. The run works in the background; every error is caught. After a stop or a timeout the agent has 5 s to end; then the core ends the run itself. After a run ends, the workspace refuses every call, so a late write cannot land. The agent sends the reply so far on every token; the core holds the newest text in `ThreadState.live` and sends a `text` event at most once per 50 ms (T-002's rough edge).
- **Order of `CoreEvent`s.** Each logged event sends `state` first, then its own event. Ask: `state` (asked). Per text: `text`. Per read or list: `state`. Per write: `state`, `wrote`; on the first write into take 1, also `state`, `shown` (reason `run`). End: `state` (took or failed); then, when take 1 got no write, `state`, `shown` (`run`) for the first take; or, after a failure while the run's take shows, `state`, `shown ""` (`run`). Keep: `state` (changing), `state` + `shown ""` (`keep`), the files land, `state` (changed). Skip: `state` (changing), `state` (changed), then `shown ""` (`skip`) when the take showed. Undo: `state` (changing), the files land, `state` (changed).
- **Keep while another take shows.** When the page shows take B and the person keeps take A, the core switches to the original with reason `show`, not `keep`, so the plugin sends an HMR round and the page does not keep B's files. When the original shows, a keep sends no `shown`.
- **Recovery** runs at start, and `settle()` runs at the start of `ask`, `show`, `keep`, `skip`, `undo`, `comment`, `resolve`, `changes`, `diff` and `export`. So a keep that fails halfway on a disk error is finished on the next request. A file that recovery cannot read or that the scope refuses counts as changed by hand, so a bad log never stops the start.

### Tests

66 new tests in `packages/core`, all offline in temp folders. The core and export tests use `FakeAgent` and the real `createTools` from `@onsite/agent` (merged from T-002), so they also test the two packages together. The workspace tests use the small `testTools`.

- `export/diff.test.ts`: the Myers diff (the classic example, empty files, 50 random pairs), counts, Loupe's changed lines, unified hunks, a new file and a missing last newline.
- `scope.test.ts`: Loupe's refusals for every path outside the source folders, several source folders, `MAX_FILE`, rule files and docs read-only, the list, `rulesFor`.
- `log.test.ts`: append and read back, a torn last line, a bad middle line, and the atomic write that keeps the old file when the rename never happens.
- `fold.test.ts`: Loupe's take states, labels, renumbering, running run and steps; a stopped take; a base take; a failed run; comments and their resolution; a change's note.
- `workspace.test.ts`: Loupe's tool tests (stays in the source folders, `MAX_CALLS`, takes of 2, base take), edit refusals, read-only rule files, a refused log, and close.
- `core.test.ts`: a full run with its event order, text pacing, busy and bad asks, stop keeps the written files, the timeout, an agent that ignores the stop, every shown-take rule, keep (write-ahead, aside, `shown` before any file), moved, skip, `not_newest`, undo refusals, a keep that fails halfway and is finished on the next request, a crash after 2 writes (a copy of the folder is the disk after the crash), a started keep finished at start with a file changed by hand, a torn last line, comments over a restart, comments sent with an ask, the `.gitignore` line, and prefs.
- `export/export.test.ts`: the changes view's groups, counts, components and comments; the diff; the export's sections, fences, rule names without their text, no secret, and save.

### Rough edges

- Each write logs the take's whole file. A long run with many edits to a large file makes a large log.
- A take cannot delete a file: the workspace has no delete.
- With one take, `Workspace.read` without a take reads take 1, as Loupe did. The contract's comment says "the version before any take"; with one take that would hide the agent's own writes.
- An ask with an empty message (allowed for 2 or 3 takes) gives the agent "Show me different takes on what I selected.", as Loupe did. The log keeps the empty message.
- A run that ends without a write logs `took` with no takes and the reply, not a failure as in Loupe, so the person sees what the agent said.
- At start, a run with no outcome fails, but its take stays shown when it was shown, so the person sees what was written.
- Keep, skip and undo answer `busy` while a run works.
- The components in the changes view come from a light scan: each changed line belongs to the last component declared at or above it. A helper function after a component counts as that component.
- A comment's line is the line in the file that the page showed then, which can be a take's version.
- The export's secret scrub replaces the values of environment variables whose names look secret (KEY, TOKEN, SECRET and similar, 8 characters or more), `sk-ant-` keys, the root's absolute path and the home folder.
- Above 2000 differences in one file, the diff counts the changed middle as replaced whole, to cap time and memory.
