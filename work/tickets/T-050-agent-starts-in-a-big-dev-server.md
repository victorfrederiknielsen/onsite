---
id: T-050
title: The agent starts in a dev server that holds many open files
status: done
owner: lead
adr:
---

## Why

On the Instruqt frontend (a large Vite + React app at https://local.instruqt.dev:3000), every ask failed at once with "spawn EBADF" in the thread. The frontend runs `vite-plugin-checker`: its TypeScript and ESLint watchers keep one file open for each source file, about 16,800 in that dev server (10 without the checker). Past about 10,000 open files, macOS refuses to start a child process from Node with EBADF, in Node 22 and 24 (a plain script that opens 12,000 files and spawns `/bin/echo` fails the same way). The Agent SDK starts Claude Code as a child process for each run, so the agent never started. Onsite's own example app holds 8 files, so no test saw it.

## Owns

`packages/agent/src/` (a new `spawner.ts`, `claude.ts`), their tests, the README.

## Done when

- [x] Each run's Claude Code process starts from a helper process that the agent starts with the dev server, while few files are open. The run's input and output pass over the helper's IPC channel (the SDK's `spawnClaudeCodeProcess`).
- [x] One helper for each process, kept across dev server restarts (a restart makes its new server in the same process). It never keeps the process alive and ends with it. A dead helper starts again on the next run.
- [x] When the helper cannot start, the SDK starts Claude Code itself, as before, and an EBADF or EMFILE failure reads as a sentence that says what to do.
- [x] A test starts a process through the helper while the test process holds 12,000 open files.
- [x] The README says that Onsite starts a helper process, and has a Troubleshooting section.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- `spawner.ts` (new): `startSpawner()` starts the helper with `node -e` (its code is a string, so the bundle needs no extra file), with an IPC channel in `advanced` serialization so buffers pass as they are. The helper spawns the command with three pipes and sends `out`, `err`, `exit` (on `close`, after the output ends) and `error` messages; the dev server sends `spawn`, `in`, `end` and `kill`. `HelperProcess` is the SDK's `SpawnedProcess`: `stdin` is a `Writable` that sends `in`, `stdout` a `PassThrough`. The SDK reads no stderr from a custom spawner; the helper keeps its last 4,000 characters. `processSpawner()` keeps one helper on `globalThis` (a `Symbol.for` key), so two copies of the module share it. `explainSpawnError()` turns EBADF and EMFILE into a sentence.
- `claude.ts`: `createClaudeAgent()` starts the helper at once (the plugin makes the agent in `configureServer`, before the other plugins' watchers open their files). Each run passes `spawnClaudeCodeProcess` while the helper is alive. `mcpServersDelivery: "initialize"`: Onsite's only MCP server runs in process, so this changes nothing but stops the SDK's deprecation warning for a custom spawner.

### Tests

- `packages/agent/src/spawner.test.ts` (new, 7 tests): input, output and the exit code through the helper; kill; a command that does not exist gives an error with ENOENT, then an exit; a process starts while the test holds 12,000 open files; one helper for the process; the EBADF sentence; other errors stay as they are.
- `packages/agent/src/claude.test.ts` (2 new): an EBADF from a query that fails as it is made, and from one that fails later, both read as the sentence; the run passes the helper to the SDK while it is alive, and none when it is gone.
- Live check with the real Agent SDK (not in the suite: it needs Claude Code and the network): a process holds 12,000 open files and starts a run with a model that does not exist. With the helper, Claude Code starts and the API refuses the model after 1.1 s. Without it (`spawner: null`), the run fails in 5 ms with the sentence; before the change it failed with "spawn EBADF". The script is in the session's scratchpad (`t050/live.ts`).
- The fix of the frontend's failure, as the person saw it, depends on the dev server: the helper must start before the checker opens its files. The plugin makes the agent in its `configureServer`, and Onsite comes before the other plugins.

### Rough edges

- The helper adds one Node process (about 40 MB) to each dev server with Onsite, also when no run happens.
- If the dev server already holds over 10,000 files when the agent is made (a restart after the checker started, with the helper dead), the helper cannot start, and the run fails with the sentence.
- The run's output takes one more hop (IPC). The SDK's messages are small; no slowdown was measured.
