// What the SDK's stream says between two tool calls: what the model does
// now (it writes the input of a file tool, or it thinks), the tokens that it
// reported, and the last data that came. claude.ts feeds every SDK message
// here. Nothing here talks to the SDK.

import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentEvent } from "@onsite/core";

export type StreamEvent = Extract<SDKMessage, { type: "stream_event" }>["event"];

/** How often a "writing" event goes out while a call's input streams, at most. */
export const WRITING_EVERY_MS = 1000;

/** The model sees each Onsite tool as `mcp__onsite__<name>`. */
const TOOL_PREFIX = /^mcp__onsite__/;

/** Onsite's name of a tool that the model calls: the MCP prefix taken off. */
export const toolName = (name: string) => name.replace(TOOL_PREFIX, "");

/** The longest path or key that InputFields keeps, in characters. A longer one is not read. */
const KEEP_MAX = 1000;

/**
 * Reads `path` and `take` from the top level of a tool call's JSON input
 * while it streams in pieces. A value is set once it is complete. It keeps
 * no other text, so a large `content` costs nothing but the scan.
 */
export class InputFields {
  path?: string;
  take?: number;
  private depth = 0;
  private inString = false;
  private escaped = false;
  /** True when the next string at the top level is a key. */
  private isKey = true;
  private key = "";
  /** The raw text of the key or path string now read; undefined when it is not kept. */
  private raw: string | undefined;
  private digits: string | undefined;

  feed(piece: string): void {
    for (const c of piece) this.char(c);
  }

  private char(c: string): void {
    if (this.inString) {
      if (this.escaped) this.escaped = false;
      else if (c === "\\") this.escaped = true;
      else if (c === '"') {
        this.inString = false;
        this.endString();
        return;
      }
      if (this.raw !== undefined) this.raw = this.raw.length < KEEP_MAX ? this.raw + c : undefined;
      return;
    }
    if (this.digits !== undefined && !(c >= "0" && c <= "9")) this.endNumber();
    switch (c) {
      case '"':
        this.inString = true;
        this.raw = this.depth === 1 && (this.isKey || this.key === "path") ? "" : undefined;
        return;
      case "{":
      case "[":
        this.depth++;
        if (this.depth === 1) this.isKey = true;
        return;
      case "}":
      case "]":
        this.depth--;
        return;
      case ":":
        if (this.depth === 1) this.isKey = false;
        return;
      case ",":
        if (this.depth === 1) this.isKey = true;
        return;
      default:
        if (this.depth === 1 && !this.isKey && this.key === "take" && c >= "0" && c <= "9") {
          this.digits = (this.digits ?? "") + c;
        }
    }
  }

  private endString(): void {
    const raw = this.raw;
    this.raw = undefined;
    if (raw === undefined) return;
    let v: unknown;
    try {
      v = JSON.parse(`"${raw}"`);
    } catch {
      return;
    }
    if (typeof v !== "string") return;
    if (this.isKey) this.key = v;
    else if (this.key === "path" && this.path === undefined) this.path = v;
  }

  private endNumber(): void {
    const n = Number(this.digits);
    this.digits = undefined;
    if (this.take === undefined && Number.isInteger(n) && n >= 1) this.take = n;
  }
}

/** The input of a file tool call that streams now. */
interface Writing {
  index: number;
  tool: "src_write" | "src_edit";
  fields: InputFields;
  chars: number;
  sentAt: number;
  sentPath: boolean;
  sentTake: boolean;
}

/**
 * What the model does now, from the top-level stream: it writes the
 * input of a src_write or src_edit call, or it thinks. It sends AgentEvents:
 * "writing" when the call starts, when its path or take first shows, at
 * most every WRITING_EVERY_MS while the input grows, and once more when
 * the input ends. A "writing" step holds after the input ends: the call
 * lands soon, and the core clears the step then. "idle" clears it when
 * the next message starts, or when a block that is no file call starts.
 */
export class NowDoing {
  private writing: Writing | undefined;
  private thinking: number | undefined;
  private state: "idle" | "writing" | "thinking" = "idle";

  private readonly emit: (e: AgentEvent) => void;
  private readonly every: number;
  private readonly now: () => number;

  constructor(emit: (e: AgentEvent) => void, every = WRITING_EVERY_MS, now: () => number = Date.now) {
    this.emit = emit;
    this.every = every;
    this.now = now;
  }

  stream(e: StreamEvent): void {
    switch (e.type) {
      case "message_start":
        this.writing = undefined;
        this.thinking = undefined;
        this.idle();
        return;
      case "content_block_start": {
        const b = e.content_block;
        this.writing = undefined;
        this.thinking = undefined;
        const tool = b.type === "tool_use" ? toolName(b.name) : "";
        if (tool === "src_write" || tool === "src_edit") {
          this.writing = {
            index: e.index,
            tool,
            fields: new InputFields(),
            chars: 0,
            sentAt: 0,
            sentPath: false,
            sentTake: false,
          };
          this.send();
        } else if (b.type === "thinking" || b.type === "redacted_thinking") {
          this.thinking = e.index;
          if (this.state !== "thinking") {
            this.state = "thinking";
            this.emit({ type: "thinking" });
          }
        } else {
          this.idle();
        }
        return;
      }
      case "content_block_delta": {
        const w = this.writing;
        if (!w || e.index !== w.index || e.delta.type !== "input_json_delta") return;
        w.chars += e.delta.partial_json.length;
        w.fields.feed(e.delta.partial_json);
        const fresh = (w.fields.path !== undefined && !w.sentPath) || (w.fields.take !== undefined && !w.sentTake);
        if (fresh || this.now() - w.sentAt >= this.every) this.send();
        return;
      }
      case "content_block_stop":
        if (this.writing && e.index === this.writing.index) {
          this.send();
          this.writing = undefined;
        } else if (this.thinking !== undefined && e.index === this.thinking) {
          this.thinking = undefined;
          this.idle();
        }
        return;
    }
  }

  private send(): void {
    const w = this.writing;
    if (!w) return;
    w.sentAt = this.now();
    w.sentPath = w.fields.path !== undefined;
    w.sentTake = w.fields.take !== undefined;
    this.state = "writing";
    this.emit({
      type: "writing",
      tool: w.tool,
      ...(w.fields.path !== undefined ? { path: w.fields.path } : {}),
      ...(w.fields.take !== undefined ? { take: w.fields.take } : {}),
      chars: w.chars,
    });
  }

  /**
   * Notes a system message of Claude Code. "thinking_tokens" comes while
   * the model thinks with its thinking left out of the stream, which then
   * carries only pings: it gives a running estimate of the thinking
   * tokens, sent on at most every WRITING_EVERY_MS. "api_retry" says that a
   * call to the API failed and Claude Code tries again.
   */
  system(m: { subtype: string } & Record<string, unknown>): void {
    if (m.subtype === "thinking_tokens" && typeof m.estimated_tokens === "number") {
      if (this.writing) return;
      const fresh = this.state !== "thinking";
      if (!fresh && this.now() - this.tokensAt < this.every) return;
      this.state = "thinking";
      this.tokensAt = this.now();
      this.emit({ type: "thinking", tokens: Math.round(m.estimated_tokens) });
    } else if (m.subtype === "api_retry" && typeof m.attempt === "number" && typeof m.max_retries === "number") {
      this.writing = undefined;
      this.thinking = undefined;
      this.state = "idle";
      const status = typeof m.error_status === "number" ? m.error_status : undefined;
      this.emit({ type: "retrying", attempt: m.attempt, max: m.max_retries, ...(status ? { status } : {}) });
    }
  }

  private tokensAt = 0;

  private idle(): void {
    if (this.state === "idle") return;
    this.state = "idle";
    this.emit({ type: "idle" });
  }
}

/**
 * The tokens that the stream reported, by message: message_start gives
 * the input and the first output count; message_delta gives the totals so
 * far. A run that stops before the SDK's result has only these.
 */
export class StreamTokens {
  private readonly byMessage = new Map<string, { input: number[]; output: number }>();
  private current: string | undefined;

  stream(e: StreamEvent): void {
    if (e.type === "message_start") {
      const u = e.message.usage;
      this.current = e.message.id;
      this.byMessage.set(e.message.id, {
        input: [u?.input_tokens ?? 0, u?.cache_creation_input_tokens ?? 0, u?.cache_read_input_tokens ?? 0],
        output: u?.output_tokens ?? 0,
      });
    } else if (e.type === "message_delta" && this.current !== undefined) {
      const m = this.byMessage.get(this.current);
      const u = e.usage;
      if (!m || !u) return;
      const next = [u.input_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens];
      m.input = m.input.map((old, i) => next[i] ?? old);
      if (typeof u.output_tokens === "number") m.output = u.output_tokens;
    }
  }

  /** True when the stream reported any tokens. */
  get seen(): boolean {
    return this.byMessage.size > 0;
  }

  get input(): number {
    let n = 0;
    for (const m of this.byMessage.values()) n += m.input.reduce((a, b) => a + b, 0);
    return n;
  }

  get output(): number {
    let n = 0;
    for (const m of this.byMessage.values()) n += m.output;
    return n;
  }
}

/** "0.4 s", "12 s", "4 min 10 s". */
export function ago(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return `${s.toFixed(1)} s`;
  if (s < 60) return `${Math.floor(s)} s`;
  const m = Math.floor(s / 60);
  const rest = Math.floor(s % 60);
  return rest ? `${m} min ${rest} s` : `${m} min`;
}

/**
 * The last data that came for a run, in plain words, and when. It also
 * knows when the run was last alive: data came, or a tool call works or
 * ended. The stall check reads that.
 */
export class LastData {
  /** The last data, in plain words, such as "thinking"; "" before any came. */
  what = "";
  at: number;
  private toolAt: number;
  private tools = 0;
  private readonly blocks = new Map<number, string>();

  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
    this.at = now();
    this.toolAt = this.at;
  }

  /** Notes one SDK message. */
  message(m: SDKMessage): void {
    this.what = this.describe(m);
    this.at = this.now();
  }

  toolStart(): void {
    this.tools++;
    this.toolAt = this.now();
  }

  toolEnd(): void {
    this.tools = Math.max(0, this.tools - 1);
    this.toolAt = this.now();
  }

  /** When the run was last alive: now while a tool call works. */
  alive(): number {
    return this.tools > 0 ? this.now() : Math.max(this.at, this.toolAt);
  }

  /** "Last data from Claude: thinking, 4 min 10 s before the end." */
  line(end = this.now()): string {
    if (!this.what) return "Claude sent no data in this run.";
    return `Last data from Claude: ${this.what}, ${ago(end - this.at)} before the end.`;
  }

  private describe(m: SDKMessage): string {
    if (m.type === "assistant") return "a whole message";
    if (m.type === "user") return "a tool result";
    if (m.type === "system") return "a status message";
    if (m.type === "tool_progress")
      return `Claude Code waiting for the ${toolName(m.tool_name)} tool, ${Math.round(m.elapsed_time_seconds)} s into it`;
    if (m.type !== "stream_event") return m.type;
    const e = m.event;
    switch (e.type) {
      case "message_start":
        return "the start of a message";
      case "message_delta":
      case "message_stop":
        return "the end of a message";
      case "content_block_start": {
        const b = e.content_block;
        const name =
          b.type === "tool_use"
            ? `a ${toolName(b.name)} call`
            : b.type === "thinking" || b.type === "redacted_thinking"
              ? "thinking"
              : b.type === "text"
                ? "text"
                : b.type;
        this.blocks.set(e.index, name);
        return `the start of ${name}`;
      }
      case "content_block_delta": {
        const name = this.blocks.get(e.index) ?? "a block";
        return name.endsWith(" call") ? `the input of ${name}` : name;
      }
      case "content_block_stop":
        return `the end of ${this.blocks.get(e.index) ?? "a block"}`;
      default:
        return "a stream event";
    }
  }
}
