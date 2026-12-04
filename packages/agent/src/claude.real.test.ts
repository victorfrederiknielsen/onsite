// One run with the real Agent SDK and model. It runs only when
// ONSITE_REAL_AGENT=1, with the developer's Claude login or
// ANTHROPIC_API_KEY. Set ONSITE_MODEL to pick a model.

import { type AgentAsk, cleanCard, cleanOptions, OnsiteError, type PageContext, type Workspace } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { createClaudeAgent } from "./claude.ts";
import { createTools } from "./tools.ts";

const real = process.env.ONSITE_REAL_AGENT === "1";

/** A workspace over files in memory, with one take. */
function memoryWorkspace(disk: Record<string, string>) {
  const take = new Map<string, string>();
  const get = (path: string) => {
    const v = take.get(path) ?? disk[path];
    if (v === undefined) throw new OnsiteError("not_found", `${path} does not exist.`);
    return v;
  };
  const put = (path: string, content: string) => {
    take.set(path, content);
    return { path, from: 1, to: content.split("\n").length };
  };
  const ws: Workspace = {
    run: "real",
    count: 1,
    list: async (dir) => [...new Set([...Object.keys(disk), ...take.keys()])].filter((p) => p.startsWith(`${dir}/`)),
    read: async (path) => get(path),
    write: async (path, content) => put(path, content),
    edit: async (path, old, replacement) => {
      const cur = get(path);
      if (cur.split(old).length !== 2) throw new OnsiteError("bad_request", "old must occur exactly once.");
      return put(path, cur.replace(old, replacement));
    },
    note: async (_take, input) => ({
      card: cleanCard(input),
      options: cleanOptions(
        input.options,
        [...take].map(([path, content]) => ({ path, content })),
      ),
    }),
    takes: () => [],
  };
  return { ws, take };
}

describe.skipIf(!real)("createClaudeAgent with the real SDK", () => {
  it("makes a take through the four tools", { timeout: 240_000 }, async () => {
    const { ws, take } = memoryWorkspace({
      "src/App.tsx": 'export function App() {\n  return <button className="pay">Pay</button>;\n}\n',
    });
    const ask: AgentAsk = {
      run: "real",
      message: 'Change the label of the pay button to "Pay now".',
      count: 1,
      comments: [],
      rules: [],
      src: ["src"],
      skills: [],
    };
    const context: PageContext = {
      selection: [{ src: "src/App.tsx:2:10", comp: "App", tag: "button", html: '<button class="pay">Pay</button>' }],
      page: {
        route: "/",
        title: "Demo",
        viewport: { w: 800, h: 600 },
        scheme: "light",
        outline: "button: Pay",
        text: "Pay",
        cut: false,
      },
    };
    const texts: string[] = [];
    const agent = createClaudeAgent(process.env.ONSITE_MODEL ? { model: process.env.ONSITE_MODEL } : {});
    const out = await agent.run(
      ask,
      context,
      createTools(ws),
      (e) => {
        if (e.type === "text") texts.push(e.text);
      },
      new AbortController().signal,
    );
    console.log(JSON.stringify({ reply: out.reply, usage: out.usage, texts: texts.length }, null, 2));
    expect(take.get("src/App.tsx")).toContain("Pay now");
    expect(out.reply).not.toBe("");
    expect(texts.length).toBeGreaterThan(0);
    expect(out.usage.costUSD).toBeGreaterThan(0);
  });
});
