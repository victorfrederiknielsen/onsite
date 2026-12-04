import type {
  McpSdkServerConfigWithInstance,
  Options,
  SDKMessage,
  SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  type AgentAsk,
  type AgentEvent,
  CALLS_PER_TAKE,
  cleanCard,
  cleanOptions,
  type PageContext,
  type Tool,
  type Workspace,
} from "@onsite/core";
import { describe, expect, it, vi } from "vitest";
import { createClaudeAgent, finalReply, maxCalls, maxTurns, type QueryFn } from "./claude.ts";
import { InputFields, NowDoing } from "./stream.ts";
import { createTools } from "./tools.ts";

const context: PageContext = {
  selection: [],
  page: { route: "/", title: "t", viewport: { w: 1, h: 1 }, scheme: "light", outline: "", text: "", cut: false },
};
const ask: AgentAsk = { run: "r1", message: "m", count: 1, comments: [], rules: [], src: ["src"], skills: [] };
const names = ["src_list", "src_read", "src_write", "src_edit"] as const;
const allowed = names.map((n) => `mcp__onsite__${n}`);

/** Stub tools that answer with their name and input. */
function stubTools(seen: unknown[] = []): Tool[] {
  return names.map((name) => ({
    name,
    description: `The ${name} tool.`,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["path"],
      properties: { path: { type: "string", maxLength: 300, description: "The file." } },
    },
    call: async (input) => {
      seen.push(input);
      return { text: `${name} ${JSON.stringify(input)}` };
    },
  }));
}

// ─── SDK messages, as the stub query sends them ───────────────────────

const base = { uuid: "00000000-0000-0000-0000-000000000000", session_id: "s" };
const msg = (m: Record<string, unknown>) => ({ ...base, ...m }) as unknown as SDKMessage;
const init = (tools = allowed, servers = [{ name: "onsite", status: "connected" }]) =>
  msg({ type: "system", subtype: "init", tools, mcp_servers: servers, model: "m", cwd: "/" });
const ev = (event: Record<string, unknown>) => msg({ type: "stream_event", parent_tool_use_id: null, event });
const start = (id: string) => ev({ type: "message_start", message: { id } });
const textStart = (index = 0) => ev({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
const toolStart = (index: number) =>
  ev({ type: "content_block_start", index, content_block: { type: "tool_use", id: "t", name: "x", input: {} } });
const delta = (text: string, index = 0) =>
  ev({ type: "content_block_delta", index, delta: { type: "text_delta", text } });
const blockStop = (index = 0) => ev({ type: "content_block_stop", index });
const assistant = (id: string, text: string, error?: string) =>
  msg({
    type: "assistant",
    parent_tool_use_id: null,
    message: { id, content: [{ type: "text", text }] },
    ...(error ? { error } : {}),
  });
const success = (result = "done") =>
  msg({
    type: "result",
    subtype: "success",
    is_error: false,
    result,
    total_cost_usd: 0.07,
    num_turns: 3,
    duration_ms: 1234,
    modelUsage: {
      m: { inputTokens: 100, outputTokens: 50, cacheReadInputTokens: 20, cacheCreationInputTokens: 5, costUSD: 0.07 },
    },
  });

/**
 * A stub query. `script` gets the options and an MCP client of the served
 * tools, as the model would call them, and yields SDK messages.
 */
function stubQuery(script: (o: Options, mcp: () => Promise<Client>) => AsyncGenerator<SDKMessage>) {
  const seen: {
    options?: Options;
    prompt?: string;
    stream?: AsyncIterable<SDKUserMessage>;
    closed: boolean;
  } = { closed: false };
  const query: QueryFn = ({ prompt, options }) => {
    seen.options = options;
    if (typeof prompt === "string") seen.prompt = prompt;
    else seen.stream = prompt;
    let client: Promise<Client> | undefined;
    const mcp = () => {
      client ??= connect(options);
      return client;
    };
    const gen = script(options, mcp);
    const close = () => {
      seen.closed = true;
    };
    return Object.assign(gen, { close });
  };
  return { query, seen };
}

/** Connects an MCP client to the in-process server that the options carry. */
async function connect(options: Options): Promise<Client> {
  const server = options.mcpServers?.onsite as McpSdkServerConfigWithInstance;
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.instance.connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  return client;
}

const never = () => new Promise<never>(() => {});

/** An onEvent that keeps the text of each text event. */
const textsInto =
  (texts: string[]) =>
  (e: AgentEvent): void => {
    if (e.type === "text") texts.push(e.text);
  };

describe("createClaudeAgent", () => {
  it("streams the reply so far as whole text and reads the usage", async () => {
    const { query, seen } = stubQuery(async function* () {
      yield init();
      yield start("m1");
      yield textStart();
      yield delta("I will make ");
      yield delta("the row red.");
      yield blockStop();
      yield toolStart(1);
      yield blockStop(1);
      yield assistant("m1", "I will make the row red."); // seen in the stream: not added again
      yield start("m2");
      yield textStart();
      yield delta("Done.");
      yield blockStop();
      yield success("Done.");
    });
    const texts: string[] = [];
    const out = await createClaudeAgent({ query }).run(
      ask,
      context,
      stubTools(),
      textsInto(texts),
      new AbortController().signal,
    );
    expect(texts).toEqual(["I will make", "I will make the row red.", "I will make the row red.\n\nDone."]);
    // The live text holds every turn; the stored reply is the last turn only.
    expect(out).toEqual({
      reply: "Done.",
      usage: { costUSD: 0.07, inputTokens: 125, outputTokens: 50, turns: 3, durationMs: 1234 },
    });
    expect(seen.prompt).toContain('kind="message"');
    expect(seen.closed).toBe(true);
  });

  it("stores the final answer once, not each turn's narration", async () => {
    // Two turns opened with nearly the same sentence; the live text keeps both.
    const turns = [
      "I'll improve the project budget display to make it easier to scan at a glance by enhancing the visual hierarchy and emphasis.",
      "I'll improve the budget display by making the spent amount more prominent and creating a better visual hierarchy.",
      "I've reorganized the budget display in `ProjectCard.tsx`: the spent amount is larger and the total is quieter.",
    ];
    const { query } = stubQuery(async function* () {
      yield init();
      for (const [i, t] of turns.entries()) {
        yield start(`m${i}`);
        yield textStart();
        yield delta(t);
        yield blockStop();
        if (i < turns.length - 1) {
          yield toolStart(1);
          yield blockStop(1);
        }
      }
      yield success(turns[2]);
    });
    const texts: string[] = [];
    const out = await createClaudeAgent({ query }).run(
      ask,
      context,
      stubTools(),
      textsInto(texts),
      new AbortController().signal,
    );
    expect(texts.at(-1)).toBe(turns.join("\n\n"));
    expect(out.reply).toBe(turns[2]);
  });

  it("keeps the concept lines of a takes run when the last turn has no text", async () => {
    const { query } = stubQuery(async function* () {
      yield init();
      yield start("m1");
      yield textStart();
      yield delta("Take 1: A progress ring\nTake 2: A slim bar");
      yield blockStop();
      yield toolStart(1);
      yield blockStop(1);
      yield start("m2");
      yield toolStart(0);
      yield blockStop(0);
      yield start("m3");
      yield success("");
    });
    const out = await createClaudeAgent({ query }).run(
      { ...ask, count: 2 },
      context,
      stubTools(),
      () => {},
      new AbortController().signal,
    );
    expect(out.reply).toBe("Take 1: A progress ring\nTake 2: A slim bar");
  });

  it("uses whole assistant messages when no stream comes", async () => {
    const { query } = stubQuery(async function* () {
      yield init();
      yield assistant("m1", "Made it.");
      yield success("Made it.");
    });
    const out = await createClaudeAgent({ query }).run(
      ask,
      context,
      stubTools(),
      () => {},
      new AbortController().signal,
    );
    expect(out.reply).toBe("Made it.");
  });

  it("allows only the four tools and nothing from the developer's machine", async () => {
    const { query, seen } = stubQuery(async function* () {
      yield success();
    });
    await createClaudeAgent({ query, model: "claude-x", cwd: "/app" }).run(
      ask,
      context,
      stubTools(),
      () => {},
      new AbortController().signal,
    );
    const o = seen.options!;
    expect(o.tools).toEqual([]);
    expect(o.allowedTools).toEqual(allowed);
    expect(Object.keys(o.mcpServers ?? {})).toEqual(["onsite"]);
    expect(o.strictMcpConfig).toBe(true);
    expect(o.settingSources).toEqual([]);
    expect(o.plugins).toEqual([]);
    expect(o.skills).toEqual([]);
    expect(o.agents).toEqual({});
    expect(o.hooks).toEqual({});
    expect(o.permissionMode).toBe("dontAsk");
    expect(o.includePartialMessages).toBe(true);
    expect(o.persistSession).toBe(false);
    expect(o.verbatimPrompts).toBe(true);
    expect(o.maxTurns).toBe(maxTurns(1));
    // Thinking streams as a summary, so a long think shows as "Thinking…" and not as a hang.
    expect(o.thinking).toEqual({ type: "adaptive", display: "summarized" });
    expect(o.model).toBe("claude-x");
    expect(o.cwd).toBe("/app");
    expect(typeof o.systemPrompt).toBe("string");
    expect(o.systemPrompt).toContain("Design taste");
    // Without a callback, "dontAsk" denies every tool that allowedTools does not name.
    expect(o.canUseTool).toBeUndefined();
    expect(o.disallowedTools).toBeUndefined();
  });

  it("gives a run more turns and tool calls for each take it asks for", async () => {
    expect(maxCalls(1)).toBe(CALLS_PER_TAKE);
    expect(maxCalls(3)).toBe(3 * CALLS_PER_TAKE);
    expect(maxTurns(3)).toBeGreaterThan(maxCalls(3));
    const { query, seen } = stubQuery(async function* () {
      yield success();
    });
    await createClaudeAgent({ query }).run(
      { ...ask, count: 3 },
      context,
      stubTools(),
      () => {},
      new AbortController().signal,
    );
    expect(seen.options!.maxTurns).toBe(maxTurns(3));
  });

  it("serves the tools in process with their JSON Schema, and holds the tool call limit", async () => {
    const seenInputs: unknown[] = [];
    let listed: unknown;
    const answers: unknown[] = [];
    const { query } = stubQuery(async function* (_o, mcp) {
      const client = await mcp();
      listed = (await client.listTools()).tools;
      for (let i = 0; i <= maxCalls(1); i++) {
        answers.push(await client.callTool({ name: "src_read", arguments: { path: `src/${i}.ts` } }));
      }
      yield success();
    });
    await createClaudeAgent({ query }).run(ask, context, stubTools(seenInputs), () => {}, new AbortController().signal);
    const tools = listed as Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>;
    expect(tools.map((t) => t.name)).toEqual([...names]);
    expect(tools[1]?.description).toBe("The src_read tool.");
    expect(tools[1]?.inputSchema).toMatchObject({
      type: "object",
      required: ["path"],
      properties: { path: { type: "string", maxLength: 300, description: "The file." } },
    });
    expect(answers[0]).toEqual({ content: [{ type: "text", text: 'src_read {"path":"src/0.ts"}' }] });
    expect(seenInputs).toHaveLength(maxCalls(1));
    expect(answers[maxCalls(1)]).toEqual({
      content: [{ type: "text", text: `This run has used its ${maxCalls(1)} tool calls. Stop and reply.` }],
      isError: true,
    });
  });

  it("stops at once on abort and resolves stopped with the reply so far", async () => {
    const ac = new AbortController();
    let aborted = false;
    const { query, seen } = stubQuery(async function* (options) {
      options.abortController?.signal.addEventListener("abort", () => {
        aborted = true;
      });
      yield init();
      yield ev({
        type: "message_start",
        message: {
          id: "m1",
          usage: { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 85, output_tokens: 1 },
        },
      });
      yield textStart();
      yield delta("Working on it.");
      yield ev({ type: "message_delta", delta: {}, usage: { output_tokens: 40 } });
      await never();
    });
    const out = await createClaudeAgent({ query }).run(
      ask,
      context,
      stubTools(),
      (e) => {
        if (e.type === "text") setTimeout(() => ac.abort(), 5);
      },
      ac.signal,
    );
    expect(out.stopped).toBe(true);
    expect(out.reply).toBe("Working on it.");
    // No result from the SDK: the tokens that the stream reported, and no cost.
    expect(out.usage.costUSD).toBeUndefined();
    expect(out.usage).toMatchObject({ inputTokens: 100, outputTokens: 40, turns: 1 });
    expect(out.last).toMatch(/^Last data from Claude: the end of a message, \d+\.\d s before the end\.$/);
    expect(aborted).toBe(true);
    expect(seen.closed).toBe(true);
  });

  it("does not start a query when the signal is already aborted", async () => {
    const { query, seen } = stubQuery(async function* () {
      yield success();
    });
    const ac = new AbortController();
    ac.abort();
    const out = await createClaudeAgent({ query }).run(ask, context, stubTools(), () => {}, ac.signal);
    expect(out.stopped).toBe(true);
    expect(seen.options).toBeUndefined();
  });

  it("answers tool calls after Stop with an error, without running the tool", async () => {
    const ac = new AbortController();
    const inputs: unknown[] = [];
    let answer: unknown;
    const { query } = stubQuery(async function* (_o, mcp) {
      yield init();
      ac.abort();
      answer = await (await mcp()).callTool({ name: "src_write", arguments: { path: "src/a.ts" } });
      await never();
    });
    const out = await createClaudeAgent({ query }).run(ask, context, stubTools(inputs), () => {}, ac.signal);
    expect(out.stopped).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(inputs).toEqual([]);
    expect(answer).toMatchObject({ isError: true });
  });

  it("answers a tool call that hangs with an error after the limit, names it in the terminal, and goes on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const events: AgentEvent[] = [];
    const answers: unknown[] = [];
    const tools = stubTools().map((t) => (t.name === "src_read" ? { ...t, call: () => never() } : t));
    const { query } = stubQuery(async function* (_o, mcp) {
      yield init();
      const client = await mcp();
      answers.push(await client.callTool({ name: "src_read", arguments: { path: "src/Labs.tsx" } }));
      answers.push(await client.callTool({ name: "src_list", arguments: { path: "src" } }));
      yield success();
    });
    try {
      await createClaudeAgent({ query, toolLimitMs: 50 }).run(
        ask,
        context,
        tools,
        (e) => events.push(e),
        new AbortController().signal,
      );
      expect(answers[0]).toMatchObject({ isError: true });
      expect(JSON.stringify(answers[0])).toContain("did not answer");
      // The next call runs: the run went on.
      expect(answers[1]).not.toMatchObject({ isError: true });
      expect(warn.mock.calls.flat().join(" ")).toContain("src_read tool did not answer");
      expect(warn.mock.calls.flat().join(" ")).toContain("src/Labs.tsx");
      // Each call shows as a live step while it works, and clears when it answers.
      expect(events.filter((e) => e.type === "tool" || e.type === "idle")).toEqual([
        { type: "tool", tool: "src_read", path: "src/Labs.tsx" },
        { type: "idle" },
        { type: "tool", tool: "src_list", path: "src" },
        { type: "idle" },
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it("fails when the session offers any other tool or MCP server", async () => {
    for (const bad of [init([...allowed, "Bash"]), init(allowed, [{ name: "github", status: "connected" }])]) {
      const { query } = stubQuery(async function* () {
        yield bad;
        yield success();
      });
      await expect(
        createClaudeAgent({ query }).run(ask, context, stubTools(), () => {}, new AbortController().signal),
      ).rejects.toThrow("tools that Onsite does not allow");
    }
  });

  it("allows skill_read when the run gets it, and still refuses every other tool", async () => {
    const skill: Tool = {
      name: "skill_read",
      description: "The skill_read tool.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["skill"],
        properties: { skill: { type: "string", enum: ["project:design-system"] } },
      },
      call: async (input) => ({ text: `skill_read ${JSON.stringify(input)}` }),
    };
    const withSkill = [...allowed, "mcp__onsite__skill_read"];
    const skillAsk: AgentAsk = {
      ...ask,
      skills: [
        {
          id: "project:design-system",
          name: "design-system",
          description: "The house tokens.",
          source: "project",
          path: ".claude/skills/design",
          enabled: true,
        },
      ],
    };
    let answer: unknown;
    const { query, seen } = stubQuery(async function* (_o, mcp) {
      yield init(withSkill);
      answer = await (await mcp()).callTool({ name: "skill_read", arguments: { skill: "project:design-system" } });
      yield success();
    });
    await createClaudeAgent({ query }).run(
      skillAsk,
      context,
      [...stubTools(), skill],
      () => {},
      new AbortController().signal,
    );
    expect(seen.options?.allowedTools).toEqual(withSkill);
    expect(seen.options?.tools).toEqual([]);
    expect(seen.options?.skills).toEqual([]);
    expect(seen.options?.settingSources).toEqual([]);
    expect(seen.options?.systemPrompt).toContain("design-system (skill: project:design-system)");
    expect(answer).toEqual({
      content: [{ type: "text", text: 'skill_read {"skill":"project:design-system"}' }],
    });

    // With skill_read, another tool still fails the run.
    const { query: q2 } = stubQuery(async function* () {
      yield init([...withSkill, "Bash"]);
      yield success();
    });
    await expect(
      createClaudeAgent({ query: q2 }).run(
        skillAsk,
        context,
        [...stubTools(), skill],
        () => {},
        new AbortController().signal,
      ),
    ).rejects.toThrow("tools that Onsite does not allow: Bash");

    // A run without skill_read refuses a session that offers it.
    const { query: q3 } = stubQuery(async function* () {
      yield init(withSkill);
      yield success();
    });
    await expect(
      createClaudeAgent({ query: q3 }).run(ask, context, stubTools(), () => {}, new AbortController().signal),
    ).rejects.toThrow("tools that Onsite does not allow: mcp__onsite__skill_read");
  });

  it("allows take_note from createTools, serves it with its schema, and still refuses every other tool", async () => {
    const notes: unknown[][] = [];
    const ws: Workspace = {
      run: "r1",
      count: 2,
      list: async () => [],
      read: async () => "",
      write: async (path) => ({ path, from: 1, to: 1 }),
      edit: async (path) => ({ path, from: 1, to: 1 }),
      note: async (take, input) => {
        notes.push([take, input.why]);
        const files = [{ path: "src/ring.css", content: ".ring { stroke-width: 6px /* onsite:stroke */; }" }];
        return { card: cleanCard(input), options: cleanOptions(input.options, files) };
      },
      takes: () => [],
    };
    const tools = createTools(ws);
    const all = [...allowed, "mcp__onsite__take_note"];
    const idea = "A ring with the amount left in src/components/Budget.tsx, so the number reads first.";
    const card = { title: "A budget ring", why: idea, points: ["**Ring** around it", "Amount in the middle"] };
    const stroke = { id: "stroke", label: "Stroke", kind: "range", min: 2, max: 12, step: 1, unit: "px", default: 6 };
    const choice = {
      id: "ends",
      label: "Ends",
      kind: "choice",
      values: [
        { value: "round", label: "Round" },
        { value: "butt", label: "Flat" },
      ],
      default: "round",
    };
    let listed: Array<{ name: string; inputSchema: Record<string, unknown> }> = [];
    let answers: unknown[] = [];
    const { query, seen } = stubQuery(async function* (_o, mcp) {
      yield init(all);
      const client = await mcp();
      listed = (await client.listTools()).tools as typeof listed;
      answers = [
        await client.callTool({ name: "take_note", arguments: { take: 2, ...card, options: [stroke] } }),
        await client.callTool({ name: "take_note", arguments: { take: 2, ...card, why: "Short." } }),
        // The schema takes a choice's string default too; the core then refuses the missing marker.
        await client.callTool({ name: "take_note", arguments: { take: 2, ...card, options: [choice] } }),
      ];
      yield success();
    });
    await createClaudeAgent({ query }).run(
      { ...ask, count: 2 },
      context,
      tools,
      () => {},
      new AbortController().signal,
    );
    expect(seen.options?.allowedTools).toEqual(all);
    expect(seen.options?.tools).toEqual([]);
    expect(seen.options?.systemPrompt).toContain(
      "You have five tools: src_list, src_read, src_write, src_edit and take_note.",
    );
    expect(listed.find((t) => t.name === "take_note")?.inputSchema).toMatchObject({
      type: "object",
      required: ["take", "title", "why", "points"],
      properties: {
        take: { type: "integer", minimum: 1, maximum: 2 },
        title: { type: "string" },
        points: { type: "array" },
        options: { type: "array" },
      },
    });
    expect(answers[0]).toEqual({
      content: [
        {
          type: "text",
          text: "Noted take 2: A budget ring. Options: stroke in src/ring.css. It shows once take 2 has a write.",
        },
      ],
    });
    expect(answers[1]).toMatchObject({ isError: true });
    expect(answers[2]).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining("option ends: no file of the take holds its marker") }],
    });
    expect(notes).toEqual([
      [2, idea],
      [2, "Short."],
      [2, idea],
    ]);

    // With take_note, another tool still fails the run.
    const { query: q2 } = stubQuery(async function* () {
      yield init([...all, "Bash"]);
      yield success();
    });
    await expect(
      createClaudeAgent({ query: q2 }).run(ask, context, tools, () => {}, new AbortController().signal),
    ).rejects.toThrow("tools that Onsite does not allow: Bash");
  });

  it("uses the model from the ask over its own default", async () => {
    const models: Array<string | undefined> = [];
    const { query } = stubQuery(async function* (o) {
      models.push(o.model);
      yield success();
    });
    const signal = new AbortController().signal;
    await createClaudeAgent({ query, model: "claude-plugin" }).run(
      { ...ask, model: "claude-pref" },
      context,
      stubTools(),
      () => {},
      signal,
    );
    await createClaudeAgent({ query, model: "claude-plugin" }).run(ask, context, stubTools(), () => {}, signal);
    await createClaudeAgent({ query }).run(ask, context, stubTools(), () => {}, signal);
    expect(models).toEqual(["claude-pref", "claude-plugin", undefined]);
  });

  it("rejects on a model error, and names a missing login", async () => {
    const { query } = stubQuery(async function* () {
      yield init();
      yield assistant("m1", "Invalid API key", "authentication_failed");
      yield msg({ ...(success("Invalid API key") as object), is_error: true });
    });
    await expect(
      createClaudeAgent({ query }).run(ask, context, stubTools(), () => {}, new AbortController().signal),
    ).rejects.toThrow("Claude is not logged in");
    const { query: q2 } = stubQuery(async function* () {
      yield msg({ type: "result", subtype: "error_during_execution", is_error: true, errors: ["boom"] });
    });
    await expect(
      createClaudeAgent({ query: q2 }).run(ask, context, stubTools(), () => {}, new AbortController().signal),
    ).rejects.toThrow("The agent failed: boom");
    const { query: q3 } = stubQuery(async function* () {
      yield init();
      throw new Error("spawn failed");
    });
    await expect(
      createClaudeAgent({ query: q3 }).run(ask, context, stubTools(), () => {}, new AbortController().signal),
    ).rejects.toThrow("spawn failed");
  });

  it("resolves at the turn limit with a note", async () => {
    const { query } = stubQuery(async function* () {
      yield assistant("m1", "Changed the card.");
      yield msg({
        type: "result",
        subtype: "error_max_turns",
        is_error: true,
        errors: [],
        total_cost_usd: 0.5,
        num_turns: maxTurns(1),
        duration_ms: 9,
        modelUsage: {},
      });
    });
    const out = await createClaudeAgent({ query }).run(
      ask,
      context,
      stubTools(),
      () => {},
      new AbortController().signal,
    );
    expect(out.reply).toBe(
      `Changed the card.\n\nThe run reached its limit of ${maxTurns(1)} turns, so the takes may be unfinished.`,
    );
    expect(out.usage.costUSD).toBe(0.5);
    expect(out.stopped).toBeUndefined();
  });

  it("rejects when the run takes too long", async () => {
    const { query } = stubQuery(async function* () {
      yield init();
      await never();
    });
    await expect(
      createClaudeAgent({ query, timeoutMs: 20 }).run(
        ask,
        context,
        stubTools(),
        () => {},
        new AbortController().signal,
      ),
    ).rejects.toThrow("The run took longer than");
  });
});

describe("what the run does between two tool calls", () => {
  const toolUse = (index: number, name: string) =>
    ev({ type: "content_block_start", index, content_block: { type: "tool_use", id: "t", name, input: {} } });
  const json = (index: number, partial_json: string) =>
    ev({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json } });
  const steps = (events: AgentEvent[]) => events.filter((e) => e.type !== "text" && e.type !== "alive");

  it("sends what the model writes: the tool, then the path and the take as soon as they are whole, then the size", async () => {
    const content = JSON.stringify("x".repeat(3000)).slice(1, -1);
    const { query } = stubQuery(async function* () {
      yield init();
      yield start("m1");
      yield ev({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } });
      yield ev({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "Hmm" } });
      yield blockStop(0);
      yield toolUse(1, "mcp__onsite__src_write");
      yield json(1, '{"pa');
      yield json(1, 'th": "src/compo');
      yield json(1, 'nents/Action\\"Bar.tsx", "take"');
      yield json(1, ": 2");
      yield json(1, ', "content": "');
      for (let i = 0; i < 3; i++) yield json(1, content.slice(i * 1000, (i + 1) * 1000));
      yield json(1, '"}');
      yield blockStop(1);
      yield start("m2");
      yield toolUse(0, "mcp__onsite__src_read");
      yield blockStop(0);
      yield success();
    });
    const events: AgentEvent[] = [];
    await createClaudeAgent({ query }).run(
      { ...ask, count: 2 },
      context,
      stubTools(),
      (e) => events.push(e),
      new AbortController().signal,
    );
    const path = 'src/components/Action"Bar.tsx';
    expect(steps(events)).toEqual([
      { type: "thinking" },
      { type: "idle" },
      { type: "writing", tool: "src_write", chars: 0 },
      { type: "writing", tool: "src_write", path, chars: 49 },
      // The take is whole once a character after its digits comes.
      { type: "writing", tool: "src_write", path, take: 2, chars: 66 },
      // At the end of the input: the whole size. The step holds until the call lands.
      { type: "writing", tool: "src_write", path, take: 2, chars: 3068 },
      // The next message clears it. A read is no write: nothing more.
      { type: "idle" },
    ]);
  });

  it("sends the size at most once a second while the input grows", async () => {
    let now = 0;
    const sent: AgentEvent[] = [];
    const doing = new NowDoing(
      (e) => sent.push(e),
      1000,
      () => now,
    );
    doing.stream({
      type: "content_block_start",
      index: 0,
      content_block: { type: "tool_use", id: "t", name: "src_edit", input: {} },
    } as never);
    for (let i = 0; i < 10; i++) {
      now += 300;
      doing.stream({
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: "  " },
      } as never);
    }
    // At the start, then after 1.2 s, 2.4 s and 3.0 s... once each second has passed since the last.
    expect(sent.map((e) => (e.type === "writing" ? e.chars : -1))).toEqual([0, 8, 16]);
  });

  it("shows a hidden think by its token estimate, at most once a second, and an API retry", () => {
    let now = 0;
    const sent: AgentEvent[] = [];
    const doing = new NowDoing(
      (e) => sent.push(e),
      1000,
      () => now,
    );
    for (const tokens of [120, 300, 900]) {
      doing.system({ subtype: "thinking_tokens", estimated_tokens: tokens, estimated_tokens_delta: 1 });
      now += 400;
    }
    now += 400;
    doing.system({ subtype: "thinking_tokens", estimated_tokens: 2400, estimated_tokens_delta: 1 });
    doing.system({ subtype: "api_retry", attempt: 2, max_retries: 10, retry_delay_ms: 1000, error_status: 529 });
    doing.system({ subtype: "status", status: "requesting" });
    expect(sent).toEqual([
      { type: "thinking", tokens: 120 },
      { type: "thinking", tokens: 2400 },
      { type: "retrying", attempt: 2, max: 10, status: 529 },
    ]);
  });

  it("reads the path and the take from JSON in any order and any pieces", () => {
    const f = new InputFields();
    for (const c of '{"old": "a \\"path\\": \\"x\\"", "take": 13 ,"path":"src/a\\u0062.ts", "new": "{\\"take\\": 4}"}')
      f.feed(c);
    expect(f.path).toBe("src/ab.ts");
    expect(f.take).toBe(13);
  });

  it("fails with a clear reason when Claude sends nothing for too long, and says what came last", async () => {
    const { query, seen } = stubQuery(async function* () {
      yield init();
      yield start("m1");
      yield ev({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } });
      await never();
    });
    const events: AgentEvent[] = [];
    const run = createClaudeAgent({ query, quietMs: 60, aliveEveryMs: 10 }).run(
      ask,
      context,
      stubTools(),
      (e) => events.push(e),
      new AbortController().signal,
    );
    await expect(run).rejects.toThrow(
      /^Claude sent nothing for 1 second, so the run stopped\. Ask again\. Last data from Claude: the start of thinking, 0\.\d s before the end\.$/,
    );
    expect(events.filter((e) => e.type === "alive").length).toBeGreaterThanOrEqual(1);
    expect(seen.closed).toBe(true);
  });

  it("does not fail while a tool call works longer than the quiet limit", async () => {
    const slow: Tool = {
      name: "src_read",
      description: "",
      inputSchema: { type: "object", properties: { path: { type: "string" } } },
      call: () => new Promise((r) => setTimeout(() => r({ text: "ok" }), 150)),
    };
    const { query } = stubQuery(async function* (_o, mcp) {
      yield init(["mcp__onsite__src_read"]);
      yield start("m1");
      await (await mcp()).callTool({ name: "src_read", arguments: { path: "src/a.ts" } });
      yield start("m2");
      yield success();
    });
    const out = await createClaudeAgent({ query, quietMs: 60, aliveEveryMs: 10 }).run(
      ask,
      context,
      [slow],
      () => {},
      new AbortController().signal,
    );
    expect(out.reply).toBe("done");
  });
});

describe("a run whose Claude Code process cannot start", () => {
  it("says what to do when the SDK cannot spawn it, also when the query fails as it is made", async () => {
    const ebadf = () => Object.assign(new Error("spawn EBADF"), { code: "EBADF" });
    const atOnce: QueryFn = () => {
      throw ebadf();
    };
    // biome-ignore lint/correctness/useYield: the query fails before its first message.
    const later: QueryFn = async function* () {
      throw ebadf();
    };
    for (const query of [atOnce, later]) {
      const run = createClaudeAgent({ query }).run(ask, context, stubTools(), () => {}, new AbortController().signal);
      await expect(run).rejects.toThrow(/too many files open/);
    }
  });

  it("passes the helper to the SDK as its spawner, and none when the helper is gone", async () => {
    const seen: Options[] = [];
    const query: QueryFn = async function* ({ options }) {
      seen.push(options);
      yield success("Done.");
    };
    const spawn = () => ({}) as never;
    for (const alive of [true, false]) {
      const spawner = { spawn, alive: () => alive };
      await createClaudeAgent({ query, spawner }).run(
        ask,
        context,
        stubTools(),
        () => {},
        new AbortController().signal,
      );
    }
    expect(typeof seen[0]?.spawnClaudeCodeProcess).toBe("function");
    expect(seen[1]?.spawnClaudeCodeProcess).toBeUndefined();
  });
});

describe("finalReply", () => {
  it("is the last turn's text, else the result, else the newest turn with text", () => {
    expect(finalReply(["I will look.", "Changed the card."], 1)).toBe("Changed the card.");
    expect(finalReply(["I will look.", ""], 1, " Changed it. ")).toBe("Changed it.");
    expect(finalReply(["I will look.", ""], 1)).toBe("I will look.");
    expect(finalReply([], 1, "done")).toBe("done");
    expect(finalReply([], 1)).toBe("");
  });

  it("puts the concept lines first in a takes run, for each take that the answer does not name", () => {
    const first = "Take 1: Show remaining budget as a secondary stat\nTake 2: Put the remaining budget first";
    expect(finalReply([first, "", ""], 2)).toBe(first);
    expect(finalReply([first, "Take 2 is unfinished: the label is missing."], 2)).toBe(
      `${first}\n\nTake 2 is unfinished: the label is missing.`,
    );
    // The answer names take 2 in bold: only take 1's line comes first.
    const answer = "**Take 2: Direct remaining focus** — Shows remaining budget ($10,500) as the primary number.";
    expect(finalReply([first, answer], 2)).toBe(`Take 1: Show remaining budget as a secondary stat\n\n${answer}`);
    // A line for a take that the run does not have does not count.
    expect(finalReply(["Take 1: A\nTake 3: C", "Done."], 2)).toBe("Take 1: A\n\nDone.");
    // One take: no concept lines.
    expect(finalReply(["Take 1: A", "Done."], 1)).toBe("Done.");
  });
});
