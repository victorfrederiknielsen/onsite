---
id: T-002
title: The agent runs through the Claude Agent SDK with four in-process file tools, streaming text, Stop and the person's taste
status: done
owner: agent "agent" (stream B of the bootstrap prompt)
adr: 0001
---

## Why

The bootstrap prompt, stream B: the agent makes each take in the app's real components. It must stream, stop at once, stay inside the source folders, and carry the person's design taste.

## Owns

`packages/agent/` (the fake agent in `src/fake.ts` is yours to extend; keep its public shape).

## Read first

Loupe is at `LOUPE=/Users/victornielsen/Documents/designthingy`.

- `$LOUPE/docs/adr/0062-*.md`, `$LOUPE/work/tickets/T-194-*.md` to `T-196-*.md`.
- `$LOUPE/internal/inapp/tools.go` (the tool schemas and descriptions) and `service.go` (the system prompt, `selectionText`, the fences).
- `$LOUPE/internal/runner/inapp.go`, `$LOUPE/agent/src/sdk.ts`, `session.ts`, `policy.ts`: take the ideas (tool wiring, streaming text, Stop by cancel); call the Agent SDK directly.
- `packages/core/src/contracts.ts`: `Agent`, `AgentAsk`, `AgentResult`, `Tool`, `Workspace`, `PageContext`.
- The SDK: `node_modules/@anthropic-ai/claude-agent-sdk` (its `.d.ts` and README): `query`, `createSdkMcpServer`, `tool`, partial messages, `abortController`, allowed tools.

## Done when

- [x] `createTools(ws: Workspace): Tool[]` returns `src_list`, `src_read`, `src_write`, `src_edit` with Loupe's schemas and descriptions, adapted: paths are relative to the Vite root (such as `src/App.tsx`); with `count > 1` each write names its `take`. Each `call` runs the workspace method and answers a short text; an `OnsiteError` becomes an `isError` result with its message, never a throw. File text in a read result is fenced as `file`.
- [x] `createClaudeAgent(opts: { model?: string }): Agent` runs one SDK `query` per run with an in-process MCP server that serves the given tools. It allows only those four tools: no built-in tool, no shell, no web, no file tools of the SDK, no other MCP server, no settings or hooks from the developer's machine that add tools. It streams the reply so far through `onEvent({ type: "text", text })` (partial messages), and returns the reply and the usage (cost, tokens, turns, duration). An aborted signal stops the query and resolves with `stopped: true`. `MAX_CALLS` and the turn limit hold.
- [x] **The system prompt** carries the person's taste and the rules:
  - A take is a complete, good option, not "I added a strip".
  - Simpler is almost always better: remove what is not needed, prefer progressive disclosure, never let controls overflow or wrap.
  - Make up realistic, relevant sample data, marked as sample, when the page lacks data to tell the story. Never replace or contradict real data.
  - Follow the app's own rules: read the rule files named in `ask.rules` (`AGENTS.md`, `CLAUDE.md`) and the docs they link to before writing; use the app's own component library; respect its import rules.
  - The developer sees each write in the page by hot reload; do not say you have not seen the result (a T-194 lesson).
  - With 2 or 3 takes: make each take a different concept, and start the reply with one line per take, "Take N: <concept>".
  - Write one short sentence of what you will do before the first tool call, so the overlay has text to stream (fixes the T-196 rough edge "Opus goes straight to its tools").
- [x] **The user prompt** holds the message, the selection (stamps, components, cut HTML, sizes), each selected component's props, the page snapshot, the comments sent, the base take's number, and the source folders. Every untrusted part (message, page snapshot, selection HTML, props, comments) is fenced with `fence()` from `@onsite/core`.
- [x] Tests in `npm run check`, offline: the tools over a stub `Workspace` (schemas, take numbers, errors as results, fenced reads); the prompt builder (every rule present, every untrusted part fenced, a fence-closing string inside page text cannot escape); the SDK adapter against a stubbed `query` (text streams as whole-so-far text, abort resolves `stopped`, only the four tools are allowed, usage is read). One opt-in test runs a real `query` when `ONSITE_REAL_AGENT=1`; it is skipped otherwise.

## Notes

- The core (T-001) calls `agent.run(ask, context, tools, onEvent, signal)` with tools from `createTools`. Do not import core internals; use only `@onsite/core`'s exports (contracts, `fence`, `OnsiteError`).
- Export from `src/index.ts`: `createClaudeAgent`, `createTools`, `buildSystemPrompt`, `buildPrompt`, and the fake.

### What changed

`packages/agent/src/`:

- `tools.ts`: `createTools(ws)`. Paths are relative to the Vite root. With one take, no tool asks for a take, and a read shows take 1. With 2 or 3 takes, `src_write` and `src_edit` need `take`; `src_read` without `take` reads the file before any take. `src_list` needs `dir`, because a `Workspace` does not know the source folders. A list answers one path per line; a write answers "Wrote take 2: src/App.tsx, lines 4 to 9." A read answers the file fenced as `file`. Every error (an `OnsiteError`, a bad input, any other error) becomes an `isError` result. After the signal aborts, no workspace method runs.
- `prompt.ts`: `buildSystemPrompt({ count })` and `buildPrompt(ask, context)`. Outside the fences are only the parts that pass a check: a stamp's file and line, a tag, a component name, sizes, the scheme, a comment's file and line, rule-file paths. Everything else is fenced. With 2 or 3 takes, the "Take N: <concept>" lines come first, before the first tool call. So they are also the text that streams first, and the reply starts with them.
- `claude.ts`: `createClaudeAgent(opts)`. One SDK `query` per run, with an in-process MCP server named `onsite` (`createSdkMcpServer`, `alwaysLoad`). Options: `tools: []`, `allowedTools` = the four `mcp__onsite__*` names, `permissionMode: "dontAsk"`, `strictMcpConfig`, `settingSources: []`, no plugins, skills, agents or hooks, `persistSession: false`, `verbatimPrompts: true` (no `@file` expansion of page text), `includePartialMessages: true`, `maxTurns: MAX_TURNS` (`MAX_CALLS + 5`). The run fails when the session's init names any other tool or MCP server. Tool calls run one at a time; call 61 answers an error. The reply is every top-level text block, joined by a blank line. Stop aborts the query and resolves `stopped: true` with the reply so far at once, without waiting for the SDK. A timeout (`RUN_TIMEOUT_MS`, option `timeoutMs`) rejects. The turn limit resolves with a note in the reply. A missing login rejects with "Claude is not logged in. Run `claude` and log in, or set ANTHROPIC_API_KEY."
- `package.json`: `zod` (`^4.0.0`). `createSdkMcpServer` takes Zod schemas only; `z.fromJSONSchema` turns each tool's JSON Schema into one. zod is a required peer of the SDK, so the install has no new package.

### Tests

- `tools.test.ts`: the schemas with 1 and 3 takes, take numbers, a missing or wrong take, fenced reads with a fence-closing string in the file, errors as results, no call after abort.
- `prompt.test.ts`: every taste rule and every rule in both system prompts, every untrusted part fenced (message, selection HTML, props, route, title, outline, page text, comments, a bad stamp, a bad component name), a fence-closing string in the page text stays inside its fence, the checked parts outside.
- `claude.test.ts`, against a stubbed `query`: text streams as whole-so-far text, the fallback to whole assistant messages, the locked-down options, the tools served over MCP with their JSON Schema intact (an MCP client over an in-memory transport), MAX_CALLS, abort resolves `stopped`, a call after Stop runs no tool, an extra tool or MCP server fails the run, model and login errors, the turn limit, the timeout.
- `claude.real.test.ts`: skipped unless `ONSITE_REAL_AGENT=1` (`ONSITE_MODEL` picks the model). One run with `claude-haiku-4-5` passed: the session offered only the four tools, the opening sentence streamed, the take got "Pay now", in 4.2 s for $0.012.

### Rough edges

- `claude.test.ts` imports `@modelcontextprotocol/sdk`, which `packages/agent` does not declare. It is a required peer of the Agent SDK, so it is always installed.
- The text event fires on every streamed token, with the whole text. The core may want to pace it before the WebSocket.
- `usage.inputTokens` counts input, cache-read and cache-write tokens of every model call.
- A take's "Take N:" lines come from the model. If it skips them, the core finds no labels.
- The agent does not check that `ask.count` matches `ws.count`; the core builds both from one ask.
