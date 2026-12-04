// A fake agent that replays scripted tool calls, for offline tests. It is
// interchangeable with the real agent (contracts.ts, Agent).

import type {
  Agent,
  AgentAsk,
  AgentEvent,
  AgentResult,
  PageContext,
  Tool,
  ToolName,
  ToolResult,
  Usage,
} from "@onsite/core";

/** One step of a script. */
export type ScriptStep =
  /** Call a tool with this input. The result goes to `results`. */
  | { tool: ToolName; input: Record<string, unknown> }
  /** Add text to the reply so far. */
  | { text: string }
  /** Send this event, as the real agent does while the model streams, such as a "writing" step. */
  | { event: Exclude<AgentEvent, { type: "text" }> }
  /** Wait, so a test can stop the run or reload in between. */
  | { wait: number }
  /** Wait until the test calls `open` with this name, or the run stops: a pause between takes. */
  | { gate: string }
  /** Fail the run with this message. */
  | { fail: string };

export interface Script {
  steps: ScriptStep[];
  /** The final reply. Default: the text the steps added. */
  reply?: string;
  usage?: Usage;
  /** The line on the last data that a stopped run returns (AgentResult.last). */
  last?: string;
}

/** What one call of `run` saw, for assertions. */
export interface FakeCall {
  ask: AgentAsk;
  context: PageContext;
  tools: ToolName[];
  results: Array<{ tool: ToolName; result: ToolResult }>;
}

/** A fake agent. Pass one script, or a function that picks a script for each ask. */
export class FakeAgent implements Agent {
  readonly calls: FakeCall[] = [];
  private readonly pick: (ask: AgentAsk) => Script;
  /** The gates that the test opened, and the runs that wait at a gate. */
  private readonly opened = new Set<string>();
  private readonly waiting = new Map<string, Array<() => void>>();

  constructor(script: Script | ((ask: AgentAsk) => Script)) {
    this.pick = typeof script === "function" ? script : () => script;
  }

  /** Opens a gate: a run that waits at it goes on, and a later run passes it at once. */
  open(gate: string): void {
    this.opened.add(gate);
    for (const go of this.waiting.get(gate) ?? []) go();
    this.waiting.delete(gate);
  }

  /** True while a run waits at this gate. */
  waitsAt(gate: string): boolean {
    return (this.waiting.get(gate)?.length ?? 0) > 0;
  }

  private gate(name: string, signal: AbortSignal): Promise<void> {
    if (this.opened.has(name)) return Promise.resolve();
    return new Promise((resolve) => {
      const go = () => {
        signal.removeEventListener("abort", go);
        const list = this.waiting.get(name)?.filter((x) => x !== go) ?? [];
        if (list.length > 0) this.waiting.set(name, list);
        else this.waiting.delete(name);
        resolve();
      };
      this.waiting.set(name, [...(this.waiting.get(name) ?? []), go]);
      signal.addEventListener("abort", go, { once: true });
    });
  }

  async run(
    ask: AgentAsk,
    context: PageContext,
    tools: Tool[],
    onEvent: (e: AgentEvent) => void,
    signal: AbortSignal,
  ): Promise<AgentResult> {
    const script = this.pick(ask);
    const call: FakeCall = { ask, context, tools: tools.map((t) => t.name), results: [] };
    this.calls.push(call);
    const usage = script.usage ?? { costUSD: 0, turns: script.steps.length };
    const stopped = (): AgentResult => ({
      reply: text,
      usage,
      stopped: true,
      ...(script.last ? { last: script.last } : {}),
    });
    let text = "";
    for (const step of script.steps) {
      if (signal.aborted) return stopped();
      if ("event" in step) {
        onEvent(step.event);
      } else if ("wait" in step) {
        await sleep(step.wait, signal);
      } else if ("gate" in step) {
        await this.gate(step.gate, signal);
      } else if ("text" in step) {
        text += step.text;
        onEvent({ type: "text", text });
      } else if ("fail" in step) {
        throw new Error(step.fail);
      } else {
        const tool = tools.find((t) => t.name === step.tool);
        if (!tool) throw new Error(`fake agent: no tool ${step.tool}`);
        call.results.push({ tool: step.tool, result: await tool.call(step.input, signal) });
      }
    }
    if (signal.aborted) return stopped();
    return { reply: script.reply ?? text, usage };
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
}
