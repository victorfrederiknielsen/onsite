// The real agent: one Claude Agent SDK query per run, with Onsite's tools
// served in process: the four file tools, take_note, skill_read when the
// run has turned-on skills, and page_look. The pictures of the start look go
// with the first message; page_look answers with image content. All use of
// the SDK is in this file.
//
// Lockdown: the session gets no built-in tool, no other MCP server, no
// settings, hooks, plugins or skills from the developer's machine, and it
// fails at once when its init names any tool that the run did not get.
// Skills reach the agent only through Onsite's own skill_read tool, which
// reads files and never runs them. The SDK uses the developer's own Claude
// login or ANTHROPIC_API_KEY.

import {
  createSdkMcpServer,
  type Options,
  type SDKMessage,
  type SDKResultMessage,
  type SDKUserMessage,
  type SdkMcpToolDefinition,
  query as sdkQuery,
} from "@anthropic-ai/claude-agent-sdk";
import {
  type Agent,
  type AgentAsk,
  type AgentEvent,
  type AgentResult,
  CALLS_PER_TAKE,
  duration,
  labels,
  type PageContext,
  TIME_PER_TAKE_MS,
  type Tool,
  type ToolName,
  type ToolResult,
  type Usage,
} from "@onsite/core";
import { z } from "zod";
import { buildPrompt, buildSystemPrompt } from "./prompt.ts";
import { explainSpawnError, processSpawner, type Spawner } from "./spawner.ts";
import { LastData, NowDoing, type StreamEvent, StreamTokens } from "./stream.ts";

/** The name of the in-process MCP server. The model sees each tool as `mcp__onsite__<name>`. */
export const SERVER_NAME = "onsite";

/** The most tool calls a run of `count` takes makes: CALLS_PER_TAKE for each take. */
export const maxCalls = (count: number) => Math.max(1, count) * CALLS_PER_TAKE;

/** The most turns a run of `count` takes takes. maxCalls is the limit that holds first; this one ends a run that keeps going after it. */
export const maxTurns = (count: number) => maxCalls(count) + 5;

/** The longest a run waits for data from Claude, while no tool call works, before it fails. */
export const QUIET_LIMIT_MS = 3 * 60_000;

/** The longest an Onsite tool call may take before the agent gets an error and goes on. Every tool answers in well under this. */
export const TOOL_LIMIT_MS = 60_000;
/** The same for page_look, which waits for a page itself (LOOK_WAIT_MS) and for it to settle. */
export const LOOK_TOOL_LIMIT_MS = 45_000;
/** A tool call that takes this long or more is written to the dev server's terminal, with its input. */
const SLOW_TOOL_MS = 10_000;

/** How often the agent tells the core that the run is alive ("alive" events), at most. */
export const ALIVE_EVERY_MS = 5000;

/** The SDK's `query`, or a stand-in for tests. */
export type QueryFn = (params: {
  prompt: string | AsyncIterable<SDKUserMessage>;
  options: Options;
}) => AsyncIterable<SDKMessage>;

export interface ClaudeAgentOptions {
  /** The model, such as "claude-opus-5-5". Default: the Agent SDK's default. */
  model?: string;
  /** The folder that the SDK runs in. Default: process.cwd(). */
  cwd?: string;
  /** The longest a run takes, in milliseconds. Default: TIME_PER_TAKE_MS for each take of the ask. */
  timeoutMs?: number;
  /** For tests: a stand-in for the SDK's `query`. */
  query?: QueryFn;
  /**
   * The longest a run waits for data from Claude, while no tool call
   * works, in milliseconds. Then the run fails. Default: QUIET_LIMIT_MS.
   */
  quietMs?: number;
  /** For tests: the time limit of every tool call, in milliseconds. Default: TOOL_LIMIT_MS, and LOOK_TOOL_LIMIT_MS for page_look. */
  toolLimitMs?: number;
  /** For tests: how often an "alive" event goes out, at most, in milliseconds. Default: ALIVE_EVERY_MS. */
  aliveEveryMs?: number;
  /**
   * Starts each run's Claude Code process. Default: the helper of this
   * process (spawner.ts), which the agent starts when it is made. Null
   * lets the SDK start the process itself.
   */
  spawner?: Spawner | null;
}

/** The SDK tool name of an Onsite tool. */
export const sdkToolName = (name: string) => `mcp__${SERVER_NAME}__${name}`;

/** Returns the real agent. Each run is one SDK query. */
export function createClaudeAgent(opts: ClaudeAgentOptions = {}): Agent {
  // Start the helper now, while the dev server starts and has few files open.
  if (opts.spawner === undefined && !opts.query) processSpawner();
  return {
    // The SDK can fail to start Claude Code as soon as the query is made: explain that error here.
    run: (ask, context, tools, onEvent, signal) =>
      runQuery(opts, ask, context, tools, onEvent, signal).catch((e: unknown) => {
        throw e instanceof Error ? explainSpawnError(e) : e;
      }),
  };
}

const STOPPED = Symbol("stopped");

async function runQuery(
  opts: ClaudeAgentOptions,
  ask: AgentAsk,
  context: PageContext,
  tools: Tool[],
  onEvent: (e: AgentEvent) => void,
  signal: AbortSignal,
): Promise<AgentResult> {
  const started = Date.now();
  const reply = new Reply();
  const tokens = new StreamTokens();
  const doing = new NowDoing(onEvent);
  const last = new LastData();
  // Without the SDK's result there is no cost: only the tokens that the stream reported.
  const elapsed = (): Usage => ({
    ...(tokens.seen ? { inputTokens: tokens.input, outputTokens: tokens.output } : {}),
    turns: reply.turns,
    durationMs: Date.now() - started,
  });
  if (signal.aborted) return { reply: "", usage: elapsed(), stopped: true, last: last.line() };

  // One controller ends the query on Stop and on the timeout.
  const ac = new AbortController();
  const stop = () => ac.abort();
  signal.addEventListener("abort", stop, { once: true });
  let timedOut = false;
  const limitMs = opts.timeoutMs ?? Math.max(1, ask.count) * TIME_PER_TAKE_MS;
  const timer = setTimeout(() => {
    timedOut = true;
    ac.abort();
  }, limitMs);
  const ended = new Promise<typeof STOPPED>((resolve) => {
    if (ac.signal.aborted) resolve(STOPPED);
    ac.signal.addEventListener("abort", () => resolve(STOPPED), { once: true });
  });

  // The stall check: the run fails when no data comes for quietMs while no
  // tool call works. Meanwhile it tells the core, at most every
  // aliveEveryMs, that the run is alive.
  const quietMs = opts.quietMs ?? QUIET_LIMIT_MS;
  const aliveMs = Math.max(1, Math.min(opts.aliveEveryMs ?? ALIVE_EVERY_MS, quietMs));
  let stalled = false;
  let aliveSent = 0;
  let watch: NodeJS.Timeout | undefined;
  const check = () => {
    const alive = last.alive();
    const quiet = Date.now() - alive;
    if (quiet >= quietMs) {
      stalled = true;
      ac.abort();
      return;
    }
    if (alive > aliveSent) {
      aliveSent = alive;
      onEvent({ type: "alive" });
    }
    watch = setTimeout(check, Math.max(1, Math.min(aliveMs, quietMs - quiet)));
  };

  // Exactly the tools of this run: the SDK allows them, and the init check refuses any other.
  const allowed = tools.map((t) => sdkToolName(t.name));
  const look = tools.some((t) => t.name === "page_look");
  const served = serveTools(tools, ac.signal, maxCalls(ask.count), last, onEvent, opts.toolLimitMs);
  const options = sdkOptions(opts, ask, served, allowed, ac, look);
  const q = (opts.query ?? (sdkQuery as QueryFn))({ prompt: firstMessage(ask, context), options });
  const it = q[Symbol.asyncIterator]();

  let result: SDKResultMessage | undefined;
  let failure: Error | undefined;
  let accountError: string | undefined;
  let lastText = "";
  check();
  try {
    for (;;) {
      const next = it.next();
      next.catch(() => {}); // A rejection after Stop must not go unhandled.
      const m = await Promise.race([next, ended]);
      if (m === STOPPED || m.done) break;
      const msg = m.value;
      last.message(msg);
      if (msg.type === "system" && msg.subtype === "init") {
        const extra = [
          ...msg.tools.filter((t) => !allowed.includes(t)),
          ...msg.mcp_servers.filter((s) => s.name !== SERVER_NAME).map((s) => `MCP server ${s.name}`),
        ];
        if (extra.length > 0) {
          failure = new Error(`The agent session offered tools that Onsite does not allow: ${extra.join(", ")}.`);
          break;
        }
      } else if (msg.type === "system" && (msg.subtype === "thinking_tokens" || msg.subtype === "api_retry")) {
        doing.system(msg as unknown as { subtype: string } & Record<string, unknown>);
      } else if (msg.type === "stream_event" && msg.parent_tool_use_id === null) {
        reply.stream(msg.event);
        tokens.stream(msg.event);
        doing.stream(msg.event);
      } else if (msg.type === "assistant" && msg.parent_tool_use_id === null) {
        if (msg.error) accountError = msg.error;
        reply.assistant(msg.message);
      } else if (msg.type === "result") {
        result = msg;
        break;
      }
      const text = reply.text();
      if (text !== lastText) {
        lastText = text;
        onEvent({ type: "text", text });
      }
    }
  } catch (e) {
    failure = e instanceof Error ? e : new Error(String(e));
  } finally {
    clearTimeout(timer);
    clearTimeout(watch);
    signal.removeEventListener("abort", stop);
    if (!result || failure) ac.abort();
    void it.return?.()?.catch(() => {});
    (q as { close?: () => void }).close?.();
  }

  // The live text showed every turn. The stored reply is the final answer only.
  const text = reply.final(ask.count, result?.subtype === "success" ? result.result : "");
  // One plain line on the last data, to debug a stop or a failure.
  const lastLine = last.line();
  if (signal.aborted) {
    return { reply: text, usage: result ? usageOf(result) : elapsed(), stopped: true, last: lastLine };
  }
  if (timedOut) throw new Error(`The run took longer than ${duration(limitMs)}. ${lastLine}`);
  if (stalled) {
    throw new Error(`Claude sent nothing for ${duration(quietMs)}, so the run stopped. Ask again. ${lastLine}`);
  }
  if (failure) throw withLine(failure, lastLine);
  if (!result) throw new Error(`The agent session ended without a result. ${lastLine}`);
  if (result.subtype === "error_max_turns") {
    const note = `The run reached its limit of ${maxTurns(ask.count)} turns, so the takes may be unfinished.`;
    return { reply: text ? `${text}\n\n${note}` : note, usage: usageOf(result) };
  }
  if (result.subtype !== "success" || result.is_error) {
    const detail = result.subtype === "success" ? result.result : result.errors.join("; ") || result.subtype;
    throw new Error(`${failureText(accountError, detail)} ${lastLine}`);
  }
  return { reply: text, usage: usageOf(result) };
}

/**
 * The run's first message. With the pictures of the start look, it is one
 * user message in streaming input: the prompt, then the pictures, page
 * first. The SDK keeps the input open until the run ends, as the
 * in-process tools need it. Without pictures, it is the prompt text.
 */
export function firstMessage(ask: AgentAsk, context: PageContext): string | AsyncIterable<SDKUserMessage> {
  const text = buildPrompt(ask, context);
  const images = ask.look?.images ?? [];
  if (images.length === 0) return text;
  const message: SDKUserMessage = {
    type: "user",
    parent_tool_use_id: null,
    message: {
      role: "user",
      content: [
        { type: "text", text },
        ...images.map((i) => ({
          type: "image" as const,
          source: { type: "base64" as const, media_type: i.mediaType, data: i.data },
        })),
      ],
    },
  };
  return (async function* () {
    yield message;
  })();
}

/** The SDK options of one run: Onsite's tools and nothing else. */
function sdkOptions(
  opts: ClaudeAgentOptions,
  ask: AgentAsk,
  tools: SdkMcpToolDefinition[],
  allowed: string[],
  ac: AbortController,
  look: boolean,
): Options {
  const spawner = opts.spawner === undefined ? (opts.query ? null : processSpawner()) : opts.spawner;
  return {
    // Claude Code starts from the helper (spawner.ts), so a dev server with many files open can still start it.
    ...(spawner?.alive() ? { spawnClaudeCodeProcess: (o) => spawner.spawn(o) } : {}),
    // Onsite's only MCP server runs in process, which this setting does not change. It stops
    // the SDK's warning for a custom spawner; the bundled Claude Code reads it.
    mcpServersDelivery: "initialize",
    abortController: ac,
    cwd: opts.cwd ?? process.cwd(),
    // The model from the person's settings, else the plugin's option, else the SDK's default.
    ...(ask.model || opts.model ? { model: ask.model || opts.model } : {}),
    systemPrompt: buildSystemPrompt(ask, { look }),
    // No built-in tool: no shell, no web, no file tools of the SDK.
    tools: [],
    // Onsite's tools run without a prompt. "dontAsk" denies every other tool.
    allowedTools: allowed,
    permissionMode: "dontAsk",
    mcpServers: { [SERVER_NAME]: createSdkMcpServer({ name: SERVER_NAME, version: "0.0.0", tools, alwaysLoad: true }) },
    strictMcpConfig: true,
    // No settings, hooks, CLAUDE.md, plugins, skills or agents from the developer's machine.
    // Turned-on skills come through skill_read only.
    settingSources: [],
    plugins: [],
    skills: [],
    agents: {},
    hooks: {},
    includePartialMessages: true,
    // Thinking streams as a summary. With the thinking left out, a long think sends nothing but pings,
    // and the run shows its last step for minutes, as if it hung.
    thinking: { type: "adaptive", display: "summarized" },
    persistSession: false,
    // The prompt holds text the developer did not type: no @file expansion, no slash commands.
    verbatimPrompts: true,
    maxTurns: maxTurns(ask.count),
    env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: "onsite/0.0.0" },
  };
}

/** The error with one more sentence at the end of its message. */
function withLine(e: Error, line: string): Error {
  const message = e.message.trim();
  e.message = `${message}${/[.!?]$/.test(message) ? "" : "."} ${line}`;
  return e;
}

/**
 * Wraps Onsite's tools as SDK tools. Calls run one at a time, so writes
 * never race. After `most` calls, or after Stop, a call answers an error.
 * `last` knows while a call works, so the stall check waits for it.
 */
function serveTools(
  tools: Tool[],
  signal: AbortSignal,
  most: number,
  last: LastData,
  onEvent: (e: AgentEvent) => void,
  toolLimitMs?: number,
): SdkMcpToolDefinition[] {
  let calls = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const one = async (t: Tool, args: unknown) => {
    if (signal.aborted) return result({ text: "The run was stopped. Do not call more tools.", isError: true });
    calls++;
    if (calls > most) {
      return result({ text: `This run has used its ${most} tool calls. Stop and reply.`, isError: true });
    }
    const started = Date.now();
    const input = inputLine(args);
    const limit = toolLimitMs ?? (t.name === "page_look" ? LOOK_TOOL_LIMIT_MS : TOOL_LIMIT_MS);
    let timer: NodeJS.Timeout | undefined;
    // A tool that never answers would hold the run for good: after the limit, the agent gets an error and goes on.
    const late = new Promise<ToolResult>((ok) => {
      timer = setTimeout(() => {
        console.warn(`Onsite: the ${t.name} tool did not answer in ${duration(limit)} (${input}). The run goes on.`);
        ok({
          text: `The ${t.name} tool did not answer in ${duration(limit)}, so Onsite stopped waiting. Go on without it.`,
          isError: true,
        });
      }, limit);
    });
    onEvent({ type: "tool", tool: t.name as ToolName, ...pathOf(args) });
    try {
      return result(await Promise.race([t.call(args, signal), late]));
    } catch (e) {
      return result({ text: `The tool failed: ${e instanceof Error ? e.message : String(e)}`, isError: true });
    } finally {
      clearTimeout(timer);
      const ms = Date.now() - started;
      if (ms >= SLOW_TOOL_MS && ms < limit)
        console.warn(`Onsite: the ${t.name} tool took ${Math.round(ms / 1000)} s (${input}).`);
      onEvent({ type: "idle" });
    }
  };
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    // The SDK takes a Zod schema; Onsite's tools carry JSON Schema.
    inputSchema: z.fromJSONSchema(t.inputSchema as Parameters<typeof z.fromJSONSchema>[0]) as never,
    handler: (args: unknown) => {
      last.toolStart();
      const run = queue.then(() => one(t, args));
      queue = run;
      return run.finally(() => last.toolEnd());
    },
  }));
}

/** A tool call's input in short, for the terminal: its path, else its keys. */
function inputLine(args: unknown): string {
  const a = (args ?? {}) as Record<string, unknown>;
  const path = typeof a.path === "string" ? a.path : typeof a.name === "string" ? a.name : "";
  return path ? `input: ${path}` : `input keys: ${Object.keys(a).join(", ") || "none"}`;
}

/** The path of a tool call, for its live step, when it names one. */
function pathOf(args: unknown): { path?: string } {
  const p = (args as { path?: unknown } | null)?.path;
  return typeof p === "string" ? { path: p } : {};
}

/** An MCP tool result: the text, then each picture as image content. */
function result(r: ToolResult) {
  const images = (r.images ?? []).map((i) => ({ type: "image" as const, data: i.data, mimeType: i.mediaType }));
  return {
    content: [{ type: "text" as const, text: r.text }, ...images],
    ...(r.isError ? { isError: true } : {}),
  };
}

function usageOf(r: SDKResultMessage): Usage {
  let input = 0;
  let output = 0;
  for (const m of Object.values(r.modelUsage ?? {})) {
    input += m.inputTokens + m.cacheReadInputTokens + m.cacheCreationInputTokens;
    output += m.outputTokens;
  }
  return {
    costUSD: r.total_cost_usd,
    inputTokens: input,
    outputTokens: output,
    turns: r.num_turns,
    durationMs: r.duration_ms,
  };
}

function failureText(accountError: string | undefined, detail: string): string {
  switch (accountError) {
    case "authentication_failed":
      return "Claude is not logged in. Run `claude` and log in, or set ANTHROPIC_API_KEY.";
    case "billing_error":
      return `The Claude account has a billing problem: ${detail}`;
    case "rate_limit":
      return `The Claude account hit a rate limit. Try again later. ${detail}`;
    default:
      return `The agent failed: ${detail}`;
  }
}

type Message = Extract<SDKMessage, { type: "assistant" }>["message"];

/** Joins text blocks into paragraphs and leaves out empty ones. */
const paragraphs = (parts: string[]) =>
  parts
    .map((p) => p.trim())
    .filter((p) => p !== "")
    .join("\n\n");

/**
 * The stored reply of a run, from the text of each turn in order. It is the
 * last turn's text; when that is empty, the result text; else the newest
 * turn with text. In a run of more than one take, the concept lines
 * ("Take N: ...") of earlier turns come first, for each take that the
 * answer does not name. The fold reads each take's label from these lines.
 */
export function finalReply(turns: string[], count: number, result = ""): string {
  const texts = turns.map((t) => t.trim());
  const answer = texts.at(-1) || result.trim() || texts.findLast((t) => t !== "") || "";
  if (count <= 1) return answer;
  const named = labels(answer);
  const lines = [...labels(texts.join("\n\n"))]
    .filter(([n]) => n >= 1 && n <= count && !named.has(n))
    .sort(([a], [b]) => a - b)
    .map(([n, label]) => `Take ${n}: ${label}`);
  return paragraphs([lines.join("\n"), answer]);
}

/**
 * The agent's text, by turn: every text block of the agent's top-level
 * messages, in order. Partial messages fill it as the text streams. A whole
 * assistant message adds its text only when its stream was not seen.
 */
class Reply {
  private readonly parts: Array<{ turn: string; text: string }> = [];
  private readonly streamed = new Set<string>();
  /** The ids of the turns seen, in order. */
  private readonly seen = new Set<string>();
  private turn = "";
  private current: number | undefined;

  /** The number of model turns seen. */
  get turns(): number {
    return this.seen.size;
  }

  stream(e: StreamEvent): void {
    switch (e.type) {
      case "message_start":
        this.streamed.add(e.message.id);
        this.seen.add(e.message.id);
        this.turn = e.message.id;
        this.current = undefined;
        return;
      case "content_block_start":
        this.current =
          e.content_block.type === "text"
            ? this.parts.push({ turn: this.turn, text: e.content_block.text }) - 1
            : undefined;
        return;
      case "content_block_delta":
        if (e.delta.type === "text_delta" && this.current !== undefined) this.parts[this.current]!.text += e.delta.text;
        return;
      case "content_block_stop":
        this.current = undefined;
        return;
    }
  }

  assistant(m: Message): void {
    this.seen.add(m.id);
    if (this.streamed.has(m.id)) return;
    for (const b of m.content) if (b.type === "text") this.parts.push({ turn: m.id, text: b.text });
  }

  /** The text of every turn, for the live view while the run works. */
  text(): string {
    return paragraphs(this.parts.map((p) => p.text));
  }

  /** The stored reply: see finalReply. */
  final(count: number, result?: string): string {
    const turns = [...this.seen].map((id) => paragraphs(this.parts.filter((p) => p.turn === id).map((p) => p.text)));
    return finalReply(turns, count, result);
  }
}
