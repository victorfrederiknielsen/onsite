import type { PageContext, Tool } from "@onsite/core";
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
    const agent = new FakeAgent({ steps: [{ text: "Hi" }, { tool: "src_read", input: { path: "src/a.tsx" } }] });
    const texts: string[] = [];
    const out = await agent.run(ask, context, [echo], (e) => texts.push(e.text), new AbortController().signal);
    expect(out.reply).toBe("Hi");
    expect(texts).toEqual(["Hi"]);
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
  it("rejects on a scripted failure", async () => {
    const agent = new FakeAgent({ steps: [{ fail: "no login" }] });
    await expect(agent.run(ask, context, [echo], () => {}, new AbortController().signal)).rejects.toThrow("no login");
  });
});
