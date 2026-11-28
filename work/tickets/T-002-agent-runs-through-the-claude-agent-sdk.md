---

id: T-002
title: The agent runs through the Claude Agent SDK with four in-process file tools, streaming text, Stop and the person's taste
status: next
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

- [ ] `createTools(ws: Workspace): Tool[]` returns `src_list`, `src_read`, `src_write`, `src_edit` with Loupe's schemas and descriptions, adapted: paths are relative to the Vite root (such as `src/App.tsx`); with `count > 1` each write names its `take`. Each `call` runs the workspace method and answers a short text; an `OnsiteError` becomes an `isError` result with its message, never a throw. File text in a read result is fenced as `file`.
- [ ] `createClaudeAgent(opts: { model?: string }): Agent` runs one SDK `query` per run with an in-process MCP server that serves the given tools. It allows only those four tools: no built-in tool, no shell, no web, no file tools of the SDK, no other MCP server, no settings or hooks from the developer's machine that add tools. It streams the reply so far through `onEvent({ type: "text", text })` (partial messages), and returns the reply and the usage (cost, tokens, turns, duration). An aborted signal stops the query and resolves with `stopped: true`. `MAX_CALLS` and the turn limit hold.
- [ ] **The system prompt** carries the person's taste and the rules:
  - A take is a complete, good option, not "I added a strip".
  - Simpler is almost always better: remove what is not needed, prefer progressive disclosure, never let controls overflow or wrap.
  - Make up realistic, relevant sample data, marked as sample, when the page lacks data to tell the story. Never replace or contradict real data.
  - Follow the app's own rules: read the rule files named in `ask.rules` (`AGENTS.md`, `CLAUDE.md`) and the docs they link to before writing; use the app's own component library; respect its import rules.
  - The developer sees each write in the page by hot reload; do not say you have not seen the result (a T-194 lesson).
  - With 2 or 3 takes: make each take a different concept, and start the reply with one line per take, "Take N: <concept>".
  - Write one short sentence of what you will do before the first tool call, so the overlay has text to stream (fixes the T-196 rough edge "Opus goes straight to its tools").
- [ ] **The user prompt** holds the message, the selection (stamps, components, cut HTML, sizes), each selected component's props, the page snapshot, the comments sent, the base take's number, and the source folders. Every untrusted part (message, page snapshot, selection HTML, props, comments) is fenced with `fence()` from `@onsite/core`.
- [ ] Tests in `npm run check`, offline: the tools over a stub `Workspace` (schemas, take numbers, errors as results, fenced reads); the prompt builder (every rule present, every untrusted part fenced, a fence-closing string inside page text cannot escape); the SDK adapter against a stubbed `query` (text streams as whole-so-far text, abort resolves `stopped`, only the four tools are allowed, usage is read). One opt-in test runs a real `query` when `ONSITE_REAL_AGENT=1`; it is skipped otherwise.

## Notes

- The core (T-001) calls `agent.run(ask, context, tools, onEvent, signal)` with tools from `createTools`. Do not import core internals; use only `@onsite/core`'s exports (contracts, `fence`, `OnsiteError`).
- Export from `src/index.ts`: `createClaudeAgent`, `createTools`, `buildSystemPrompt`, `buildPrompt`, and the fake.

### What changed

### Tests

### Rough edges
