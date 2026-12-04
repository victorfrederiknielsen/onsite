import type { AgentEvent, PageContext, Tool } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { FakeAgent } from "./fake.ts";

const context: PageContext = {
  selection: [],
  page: { route: "/", title: "t", viewport: { w: 1, h: 1 }, scheme: "light", outline: "", text: "", cut: false },
};
const ask = { run: "r1", message: "m", count: 1, comments: [], rules: [], src: ["src"], skills: [] };

const echo: Tool = {
  name: "src_read",
  description: "",
  inputSchema: {},
  call: async (input) => ({ text: JSON.stringify(input) }),
};

describe("FakeAgent", () => {
  it("replays tool calls and text in order", async () => {
    const agent = new FakeAgent({
      steps: [
        { text: "Hi" },
        { event: { type: "writing", tool: "src_write", path: "src/a.tsx", chars: 10 } },
        { tool: "src_read", input: { path: "src/a.tsx" } },
      ],
    });
    const events: AgentEvent[] = [];
    const out = await agent.run(ask, context, [echo], (e) => events.push(e), new AbortController().signal);
    expect(out.reply).toBe("Hi");
    expect(events).toEqual([
      { type: "text", text: "Hi" },
      { type: "writing", tool: "src_write", path: "src/a.tsx", chars: 10 },
    ]);
    expect(agent.calls[0]?.results[0]?.result.text).toBe('{"path":"src/a.tsx"}');
  });
  it("stops when the signal aborts", async () => {
    const agent = new FakeAgent({ steps: [{ wait: 1000 }, { tool: "src_read", input: {} }] });
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 10);
    const out = await agent.run(ask, context, [echo], () => {}, ac.signal);
    expect(out.stopped).toBe(true);
    expect(agent.calls[0]?.results).toEqual([]);
  });
  it("waits at a gate until the test opens it, or the run stops", async () => {
    const agent = new FakeAgent({ steps: [{ gate: "g" }, { tool: "src_read", input: { path: "a" } }] });
    const run = agent.run(ask, context, [echo], () => {}, new AbortController().signal);
    await new Promise((r) => setTimeout(r, 10));
    expect(agent.waitsAt("g")).toBe(true);
    expect(agent.calls[0]?.results).toEqual([]);
    agent.open("g");
    expect((await run).stopped).toBeUndefined();
    expect(agent.waitsAt("g")).toBe(false);
    expect(agent.calls[0]?.results).toHaveLength(1);
    // An open gate lets the next run pass at once.
    await agent.run(ask, context, [echo], () => {}, new AbortController().signal);
    expect(agent.calls[1]?.results).toHaveLength(1);

    const stopped = new FakeAgent({ steps: [{ gate: "h" }, { tool: "src_read", input: {} }] });
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 10);
    expect((await stopped.run(ask, context, [echo], () => {}, ac.signal)).stopped).toBe(true);
    expect(stopped.waitsAt("h")).toBe(false);
  });
  it("rejects on a scripted failure", async () => {
    const agent = new FakeAgent({ steps: [{ fail: "no login" }] });
    await expect(agent.run(ask, context, [echo], () => {}, new AbortController().signal)).rejects.toThrow("no login");
  });
});
