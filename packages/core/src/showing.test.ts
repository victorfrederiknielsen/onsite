// Each ask shows one of its takes at the same time as the other asks
//.

import { readFileSync } from "node:fs";
import path from "node:path";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import { afterEach, describe, expect, it } from "vitest";
import type { CoreEvent, LogEvent, OnsiteCore, ThreadState } from "./contracts.ts";
import { createCore } from "./core.ts";
import { makeApp, ORIG, pageContext, readApp, writeApp } from "./testkit.ts";

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  for (const f of cleanups.splice(0).reverse()) await f();
});

const CARD = "src/components/Card.tsx";
const CHART = "src/components/Chart.tsx";
const CSS = "src/styles.css";
const card0 = "export const Card = () => <div>card</div>;\n";
const chart0 = "export const Chart = () => <svg />;\n";
const css0 = ".card { color: black; }\n";

function app(): string {
  const a = makeApp();
  cleanups.push(a.done);
  writeApp(a.dir, ".gitignore", ".onsite/\n");
  writeApp(a.dir, CARD, card0);
  writeApp(a.dir, CHART, chart0);
  writeApp(a.dir, CSS, css0);
  return a.dir;
}

function until(core: OnsiteCore, pred: (s: ThreadState) => boolean, ms = 5000): Promise<ThreadState> {
  return new Promise((resolve, reject) => {
    if (pred(core.state())) return resolve(core.state());
    const t = setTimeout(() => {
      off();
      reject(new Error(`timed out; state ${JSON.stringify(core.state())}`));
    }, ms);
    const off = core.on(() => {
      if (pred(core.state())) {
        clearTimeout(t);
        off();
        resolve(core.state());
      }
    });
  });
}

const write = (p: string, content: string, take?: number) => ({
  tool: "src_write" as const,
  input: { path: p, content, ...(take ? { take } : {}) },
});

/** Lets one run work at a time, so the asks after the first wait in the queue. */
function oneAtOnce(dir: string): void {
  writeApp(dir, ".onsite/prefs.json", JSON.stringify({ scheme: "auto", runsAtOnce: 1 }));
}

/**
 * Two asks on different elements, one run at a time: the second waits in
 * the queue while the first works, so it starts from the disk. Each run's
 * script is picked by its message. Both runs show their take 1 when they end.
 */
async function twoRuns(scripts: Record<string, Script>, countA = 1) {
  const dir = app();
  oneAtOnce(dir);
  const agent = new FakeAgent((ask) => scripts[ask.message]!);
  const core = await createCore({ root: dir, agent, makeTools: createTools, home: path.join(dir, "no-home") });
  cleanups.push(() => core.close());
  const events: CoreEvent[] = [];
  core.on((e) => events.push(e));
  const a = await core.ask({ message: "a", count: countA, context: pageContext() });
  const b = await core.ask({ message: "b", context: pageContext() });
  expect(b.queued).toBe(1);
  await until(core, (s) => s.running.length === 0 && !s.queue && s.showing.length === 2);
  return { dir, core, events, a: a.run, b: b.run };
}

const view = (core: OnsiteCore, take: string) => core.state().takes.find((t) => t.id === take);

function logOf(dir: string): LogEvent[] {
  return readFileSync(path.join(dir, ".onsite", "log.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as LogEvent);
}

const cardA = "export const Card = () => <div>card A</div>;\n";
const chartB = "export const Chart = () => <svg>B</svg>;\n";
const cssA = ".card { color: red; }\n";
const cssB = ".card { color: blue; }\n";

describe("two asks", () => {
  it("show one take each at the same time, and the app serves both", async () => {
    const { core, a, b } = await twoRuns({
      a: { steps: [{ wait: 50 }, write(CARD, cardA)] },
      b: { steps: [write(CHART, chartB)] },
    });
    const s = core.state();
    expect(s.showing).toEqual([`${a}-1`, `${b}-1`]);
    expect(s.shown).toBe(`${b}-1`);
    expect([...core.shownFiles()].sort()).toEqual([
      [CARD, cardA],
      [CHART, chartB],
    ]);
    expect(s.takes.every((t) => t.covered === undefined)).toBe(true);
    // The log says which run each switch is for.
    const shown = logOf(core.scope.root).filter((e) => e.type === "shown");
    expect(shown.map((e) => e.payload)).toEqual([
      { take: `${a}-1`, run: a },
      { take: `${b}-1`, run: b },
    ]);
  });

  it("serve the newer run's version of a file they both change, and the older take says so", async () => {
    const { core, a, b } = await twoRuns({
      a: { steps: [{ wait: 50 }, write(CARD, cardA), write(CSS, cssA)] },
      b: { steps: [write(CHART, chartB), write(CSS, cssB)] },
    });
    expect(core.shownFiles().get(CSS)).toBe(cssB);
    expect(core.shownFiles().get(CARD)).toBe(cardA);
    expect(view(core, `${a}-1`)?.covered).toEqual([{ path: CSS, by: `${b}-1` }]);
    expect(view(core, `${b}-1`)?.covered).toBeUndefined();
    // With the newer run on the original, the older take's version shows.
    await core.show("", b);
    expect(core.shownFiles().get(CSS)).toBe(cssA);
    expect(view(core, `${a}-1`)?.covered).toBeUndefined();
  });

  it("switch the original per run: one run shows the original, the other keeps its take", async () => {
    const { core, events, a, b } = await twoRuns({
      a: { steps: [{ wait: 50 }, write(CARD, cardA)] },
      b: { steps: [write(CHART, chartB)] },
    });
    events.length = 0;
    await core.show("", a);
    let s = core.state();
    expect(s.showing).toEqual([`${b}-1`]);
    expect([...core.shownFiles().keys()]).toEqual([CHART]);
    const e = events.find((x) => x.type === "shown");
    expect(e).toMatchObject({ before: [`${a}-1`, `${b}-1`], showing: [`${b}-1`], reason: "show" });
    // The original for a run that shows it already changes nothing.
    events.length = 0;
    await core.show("", a);
    expect(events).toEqual([]);
    // Back to the take: both show again, in run order.
    await core.show(`${a}-1`);
    s = core.state();
    expect(s.showing).toEqual([`${a}-1`, `${b}-1`]);
    expect(s.shown).toBe(`${a}-1`);
    // The original for every run.
    await core.show("");
    expect(core.state().showing).toEqual([]);
    expect(core.shownFiles().size).toBe(0);
  });

  it("switch takes within one run without touching the other run", async () => {
    const { core, a, b } = await twoRuns(
      {
        a: { steps: [{ wait: 50 }, write(CARD, cardA, 1), write(CARD, "export const Card = () => <b />;\n", 2)] },
        b: { steps: [write(CHART, chartB)] },
      },
      2,
    );
    await core.show(`${a}-2`);
    expect(core.state().showing).toEqual([`${a}-2`, `${b}-1`]);
    expect(core.shownFiles().get(CARD)).toBe("export const Card = () => <b />;\n");
  });

  it("keep one run's take and leave the other run's shown take", async () => {
    const { dir, core, events, a, b } = await twoRuns(
      {
        a: { steps: [{ wait: 50 }, write(CARD, cardA, 1), write(CARD, "two\n", 2)] },
        b: { steps: [write(CHART, chartB)] },
      },
      2,
    );
    events.length = 0;
    await core.keep(`${a}-1`);
    expect(readApp(dir, CARD)).toBe(cardA);
    const s = core.state();
    // The keep sets aside only the other take of its own ask.
    expect(s.takes.map((t) => [t.id, t.state])).toEqual([
      [`${a}-1`, "kept"],
      [`${a}-2`, "aside"],
      [`${b}-1`, "open"],
    ]);
    expect(s.showing).toEqual([`${b}-1`]);
    expect([...core.shownFiles()]).toEqual([[CHART, chartB]]);
    expect(events.filter((e) => e.type === "shown").map((e) => e.type === "shown" && e.reason)).toEqual(["keep"]);
    expect(logOf(dir).find((e) => e.type === "changing")?.payload).toMatchObject({ aside: [`${a}-2`] });
  });

  it("keep one run's take, and the other run's shown take that holds a kept file goes stale and gives way", async () => {
    const { dir, core, events, a, b } = await twoRuns({
      a: { steps: [{ wait: 50 }, write(CARD, cardA), write(CSS, cssA)] },
      b: { steps: [write(CHART, chartB), write(CSS, cssB)] },
    });
    events.length = 0;
    await core.keep(`${a}-1`);
    expect(readApp(dir, CSS)).toBe(cssA);
    const s = core.state();
    expect(view(core, `${b}-1`)).toMatchObject({ state: "open", stale: [CSS] });
    expect(s.showing).toEqual([]);
    expect(core.shownFiles().size).toBe(0);
    expect(events.flatMap((e) => (e.type === "shown" ? [e.reason] : []))).toEqual(["keep", "stale"]);
    // The stale switch names its run, so it leaves other runs alone.
    expect(logOf(dir).at(-1)).toMatchObject({ type: "shown", payload: { take: "", run: b } });
  });

  it("give way to the original per run when a file goes stale", async () => {
    const { dir, core, events, a, b } = await twoRuns({
      a: { steps: [{ wait: 50 }, write(CARD, cardA)] },
      b: { steps: [write(CHART, chartB)] },
    });
    events.length = 0;
    writeApp(dir, CARD, "export const Card = () => <div>by hand</div>;\n");
    await core.diskChanged([CARD]);
    const s = core.state();
    expect(view(core, `${a}-1`)?.stale).toEqual([CARD]);
    expect(s.showing).toEqual([`${b}-1`]);
    expect(events.flatMap((e) => (e.type === "shown" ? [e.reason] : []))).toEqual(["stale"]);
  });

  it("show only the fresh take at start when one of them went stale while Onsite was off", async () => {
    const { dir, core, a, b } = await twoRuns({
      a: { steps: [{ wait: 50 }, write(CARD, cardA)] },
      b: { steps: [write(CHART, chartB)] },
    });
    await core.close();
    writeApp(dir, CHART, "export const Chart = () => <svg>pulled</svg>;\n");
    const again = await createCore({
      root: dir,
      agent: new FakeAgent({ steps: [] }),
      makeTools: createTools,
      home: path.join(dir, "no-home"),
    });
    cleanups.push(() => again.close());
    expect(again.state().showing).toEqual([`${a}-1`]);
    expect([...again.shownFiles().keys()]).toEqual([CARD]);
    expect(again.state().takes.find((t) => t.id === `${b}-1`)?.stale).toEqual([CHART]);
  });

  it("keep a take that refined another ask's take, and set the refined ask's takes aside", async () => {
    const dir = app();
    const scripts: Script[] = [
      { steps: [write(CARD, cardA, 1), write(CARD, "card two\n", 2)] },
      { steps: [write(CHART, chartB)] },
    ];
    const agent = new FakeAgent(() => scripts.shift()!);
    const core = await createCore({ root: dir, agent, makeTools: createTools, home: path.join(dir, "no-home") });
    cleanups.push(() => core.close());
    const a = await core.ask({ message: "a", count: 2, context: pageContext() });
    await until(core, (s) => s.running.length === 0);
    // The second ask refines the shown take of the first.
    const b = await core.ask({ message: "b", context: pageContext() });
    await until(core, (s) => s.running.length === 0 && s.showing.length === 2);
    expect(core.take(`${b.run}-1`)?.base).toBe(`${a.run}-1`);
    // The refining take holds the card too, so it covers the first take.
    expect(view(core, `${a.run}-1`)?.covered).toEqual([{ path: CARD, by: `${b.run}-1` }]);
    await core.keep(`${b.run}-1`);
    expect(readApp(dir, CARD)).toBe(cardA);
    expect(readApp(dir, CHART)).toBe(chartB);
    expect(core.state().takes.map((t) => t.state)).toEqual(["aside", "aside", "kept"]);
    expect(core.state().showing).toEqual([]);
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
  });

  it("note a comment on the take that serves the element's file", async () => {
    const { core, a, b } = await twoRuns({
      a: { steps: [{ wait: 50 }, write(CARD, cardA)] },
      b: { steps: [write(CHART, chartB)] },
    });
    const { id } = await core.comment({ text: "Nice", stamp: { src: `${CARD}:1:29` } });
    expect(core.state().comments.find((c) => c.id === id)?.take).toBe(`${a}-1`);
    const other = await core.comment({ text: "Hm", stamp: { src: "src/App.tsx:1:27" } });
    expect(core.state().comments.find((c) => c.id === other.id)?.take).toBe(`${b}-1`);
  });
});

describe("a new ask while two asks show a take each", () => {
  const at = (...files: string[]) => pageContext({ selection: files.map((f) => ({ src: `${f}:1:29` })) });
  const scripts = (): Record<string, Script> => ({
    a: { steps: [{ wait: 50 }, write(CARD, cardA)] },
    b: { steps: [write(CHART, chartB)] },
    c: { steps: [write(CSS, cssA)] },
  });
  /** The base that the log's `asked` event of the run names. */
  const baseOf = (dir: string, run: string) => {
    const e = logOf(dir).find((x) => x.type === "asked" && x.payload.id === run);
    if (e?.type !== "asked") throw new Error(`no ask ${run} in the log`);
    return e.payload.base;
  };

  it("builds on the take that serves the selected element, not on the take shown last", async () => {
    const { dir, core, a, b } = await twoRuns(scripts());
    expect(core.state().shown).toBe(`${b}-1`);
    const c = await core.ask({ message: "c", context: at(CARD) });
    await until(core, (s) => s.running.length === 0 && s.showing.length === 3);
    expect(baseOf(dir, c.run)).toBe(`${a}-1`);
    expect(core.take(`${c.run}-1`)?.base).toBe(`${a}-1`);
    // The new take holds the card change, and leaves the chart to ask 2.
    expect(core.take(`${c.run}-1`)?.files.map((f) => f.path)).toEqual([CARD, CSS]);
    expect(core.shownFiles().get(CHART)).toBe(chartB);
    expect(view(core, `${b}-1`)?.covered).toBeUndefined();
  });

  it("builds on the newer ask's take when the selected elements show takes of two asks", async () => {
    const { dir, core, a, b } = await twoRuns(scripts());
    await core.show(`${a}-1`);
    const c = await core.ask({ message: "c", context: at(CARD, CHART) });
    await until(core, (s) => s.running.length === 0);
    expect(baseOf(dir, c.run)).toBe(`${b}-1`);
  });

  it("builds on the take shown last when no shown take holds a selected element's file", async () => {
    const { dir, core, a } = await twoRuns(scripts());
    await core.show(`${a}-1`);
    const c = await core.ask({ message: "c", context: pageContext() });
    await until(core, (s) => s.running.length === 0);
    expect(baseOf(dir, c.run)).toBe(`${a}-1`);
  });

  it("builds on the take that the ask names, whatever is selected", async () => {
    const { dir, core, b } = await twoRuns(scripts());
    const c = await core.ask({ message: "c", context: at(CARD), base: `${b}-1` });
    await until(core, (s) => s.running.length === 0);
    expect(baseOf(dir, c.run)).toBe(`${b}-1`);
  });

  it("lets a queued ask build only on a finished run's take that serves the selection", async () => {
    const dir = app();
    oneAtOnce(dir);
    const run: Record<string, Script> = {
      a: { steps: [write(CARD, cardA)] },
      // Long enough to stay working while the test queues its asks.
      b: { steps: [write(CHART, chartB), { wait: 3000 }] },
    };
    const agent = new FakeAgent((ask) => run[ask.message] ?? { steps: [] });
    const core = await createCore({ root: dir, agent, makeTools: createTools, home: path.join(dir, "no-home") });
    cleanups.push(() => core.close());
    const a = await core.ask({ message: "a", context: at(CARD) });
    await until(core, (s) => s.running.length === 0 && s.showing.length === 1);
    // Ask 2 starts from the original, so its take does not hold the card.
    // It shows its take after its first write; then the person shows ask 1's take last.
    await core.show("");
    const b = await core.ask({ message: "b", context: at(CHART) });
    await until(core, (s) => s.showing.includes(`${b.run}-1`));
    await core.show(`${a.run}-1`);
    expect(core.state().showing).toEqual([`${a.run}-1`, `${b.run}-1`]);
    expect(core.state().shown).toBe(`${a.run}-1`);
    // The card shows ask 1's finished take: a queued ask builds on it.
    const onCard = await core.ask({ message: "c", context: at(CARD) });
    // The chart shows the working run's take: a queued ask starts from the
    // disk, not from ask 1's take that shows last.
    const onChart = await core.ask({ message: "d", context: at(CHART) });
    expect(core.state().running).toEqual([b.run]);
    expect([onCard.queued, onChart.queued]).toEqual([1, 2]);
    expect(baseOf(dir, onCard.run)).toBe(`${a.run}-1`);
    expect(baseOf(dir, onChart.run)).toBeUndefined();
    await core.cancel(onChart.run);
    // Both elements: the newer ask still works, so the base is ask 1's take.
    const onBoth = await core.ask({ message: "e", context: at(CHART, CARD) });
    expect(baseOf(dir, onBoth.run)).toBe(`${a.run}-1`);
    expect(core.state().running).toEqual([b.run]);
    for (const r of [onCard.run, onBoth.run]) await core.cancel(r);
  });
});
