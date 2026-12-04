import { BUILTIN_PRESETS, type PageContext, type WsEventName, type WsEvents } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { FAKE_PLUGIN_MODEL, FAKE_PRESET, FAKE_SKILLS, FakeOnsite } from "./fake-server.ts";

const context: PageContext = {
  selection: [],
  page: { route: "/", title: "t", viewport: { w: 1, h: 1 }, scheme: "light", outline: "", text: "", cut: false },
};

function make() {
  const sent: Array<{ event: WsEventName; data: WsEvents[WsEventName] }> = [];
  const fake = new FakeOnsite((event, data) => sent.push({ event, data }), 1);
  return { fake, sent };
}

const until = async (f: () => boolean) => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5));
};

describe("FakeOnsite", () => {
  it("streams a scripted run into takes, text and flashes", async () => {
    const { fake, sent } = make();
    const { run } = await fake.routes["POST ask"]({ message: "Budget", count: 2, context });
    await until(() => fake.state.running.length === 0);
    expect(fake.state.takes.map((t) => t.id)).toEqual([`${run}-1`, `${run}-2`]);
    expect(fake.state.shown).toBe(`${run}-1`);
    expect(sent.some((s) => s.event === "onsite:text")).toBe(true);
    expect(sent.some((s) => s.event === "onsite:flash")).toBe(true);
    expect(fake.state.entries.at(-1)?.takes).toEqual([1, 2]);
  });
  it("shows one take per ask, as the core does", async () => {
    const { fake } = make();
    const a = await fake.routes["POST ask"]({ message: "a", context });
    const b = await fake.routes["POST ask"]({ message: "b", context });
    await until(() => fake.state.running.length === 0 && !fake.state.queue);
    expect(fake.state.showing).toEqual([`${a.run}-1`, `${b.run}-1`]);
    expect(fake.state.shown).toBe(`${b.run}-1`);
    // Both write the card and the style: the older take is covered by the newer.
    expect(fake.state.takes[0]?.covered?.map((c) => c.by)).toEqual([`${b.run}-1`, `${b.run}-1`]);
    const out = await fake.routes["POST show"]({ take: "", run: b.run });
    expect(out).toMatchObject({ take: `${a.run}-1`, showing: [`${a.run}-1`] });
    expect(fake.state.takes[0]?.covered).toBeUndefined();
    await fake.routes["POST show"]({ take: "" });
    expect(fake.state.showing).toEqual([]);
  });
  it("groups runs into asks: a refine in an ask that shows a take makes its next version", async () => {
    const { fake } = make();
    const ctx = { ...context, selection: [{ src: "src/A.tsx:1:1", comp: "Budget" }] };
    const a = await fake.routes["POST ask"]({ message: "Make it bold", count: 2, context: ctx });
    await until(() => fake.state.running.length === 0);
    expect(fake.state.asks.map((x) => [x.id, x.title, x.runs])).toEqual([[a.run, "Budget", [a.run]]]);
    const seq = fake.state.asks[0]!.seq;
    const b = await fake.routes["POST ask"]({ message: "Tighter", ask: a.run, context });
    await until(() => fake.state.running.length === 0);
    expect(fake.state.asks).toHaveLength(1);
    expect(fake.state.asks[0]!.runs).toEqual([a.run, b.run]);
    expect(fake.state.asks[0]!.seq).toBeGreaterThan(seq);
    const v2 = fake.state.takes.find((t) => t.of === b.run)!;
    expect(v2).toMatchObject({ no: 1, version: 2, line: `${a.run}-1` });
    expect(fake.state.asks[0]!.shown).toBe(v2.id);
    // With the original showing, the ask makes new takes, numbered after its last take.
    await fake.routes["POST show"]({ take: "", run: b.run });
    const c = await fake.routes["POST ask"]({ message: "Something else", ask: a.run, context });
    await until(() => fake.state.running.length === 0);
    expect(fake.state.takes.filter((t) => t.of === c.run).map((t) => [t.no, t.version])).toEqual([[3, 1]]);
    // A skip drops every version of the take.
    await fake.routes["POST skip"]({ take: v2.id });
    expect(fake.state.takes.filter((t) => t.line === `${a.run}-1`).map((t) => t.state)).toEqual(["skipped", "skipped"]);
    expect(fake.asks.at(-1)).toMatchObject({ ask: a.run });
  });

  it("names a new ask by its title, else by the component, else by three words", async () => {
    const { fake } = make();
    await fake.routes["POST ask"]({ message: "a b c d", title: "  Revenue\nchart ", context });
    await fake.routes["POST ask"]({ message: "one two three four", context });
    expect(fake.state.asks.map((a) => a.title)).toEqual(["Revenue chart", "one two three"]);
  });

  it("keeps, then undoes", async () => {
    const { fake } = make();
    const { run } = await fake.routes["POST ask"]({ message: "x", context });
    await until(() => fake.state.running.length === 0);
    const kept = await fake.routes["POST keep"]({ take: `${run}-1` });
    expect(fake.state.takes[0]?.state).toBe("kept");
    await fake.routes["POST undo"]({ change: kept.change });
    expect(fake.state.takes[0]?.state).toBe("open");
  });
  it("keeps the dock anchor in prefs, as the core does", async () => {
    const { fake } = make();
    expect(await fake.routes["POST prefs"]({ scheme: "dark", dock: "top-center" })).toEqual({
      scheme: "dark",
      dock: "top-center",
    });
    expect(await fake.routes["POST prefs"]({ scheme: "light" })).toEqual({ scheme: "light", dock: "top-center" });
    expect(await fake.routes["POST prefs"]({ scheme: "light", dock: "nowhere" as never })).toEqual({
      scheme: "light",
      dock: "bottom-right",
    });
  });
  it("answers info, and the model follows the prefs", async () => {
    const { fake } = make();
    expect(await fake.handle("GET", "info", {})).toEqual({
      status: 200,
      body: { version: "0.1.0", src: ["src"], model: FAKE_PLUGIN_MODEL, pluginModel: FAKE_PLUGIN_MODEL },
    });
    await fake.handle("POST", "prefs", { model: "claude-opus-5-5" });
    expect((await fake.routes["GET info"]({})).model).toBe("claude-opus-5-5");
  });

  it("lists two project skills on and one user skill off, and follows the toggles", async () => {
    const { fake } = make();
    const { skills } = await fake.routes["GET skills"]({});
    expect(skills.map((s) => [s.id, s.source, s.enabled])).toEqual([
      ["project:ledgerly-design", "project", true],
      ["project:ui-copy", "project", true],
      ["user:frontend-design", "user", false],
    ]);
    expect(skills).toEqual(FAKE_SKILLS);
    await fake.handle("POST", "prefs", { skills: { "user:frontend-design": true, "project:ui-copy": false } });
    const after = (await fake.routes["GET skills"]({})).skills.map((s) => s.enabled);
    expect(after).toEqual([true, false, true]);
  });

  it("merges a partial save of the prefs into the saved prefs", async () => {
    const { fake } = make();
    await fake.handle("POST", "prefs", { scheme: "dark" });
    await fake.handle("POST", "prefs", { takes: 2, skills: { "user:frontend-design": true } });
    await fake.handle("POST", "prefs", { hidden: true, skills: { "project:ui-copy": false } });
    expect(await fake.routes["GET prefs"]({})).toEqual({
      scheme: "dark",
      takes: 2,
      hidden: true,
      skills: { "user:frontend-design": true, "project:ui-copy": false },
    });
    await fake.handle("POST", "prefs", { hidden: null, skills: { "user:frontend-design": null } });
    expect(await fake.routes["GET prefs"]({})).toEqual({
      scheme: "dark",
      takes: 2,
      skills: { "project:ui-copy": false },
    });
  });

  it("lists the built-in presets and the project's, and saves and deletes project presets", async () => {
    const { fake } = make();
    const list = async () => (await fake.routes["GET presets"]({})).presets;
    expect(await list()).toEqual([...BUILTIN_PRESETS, FAKE_PRESET]);
    const made = await fake.routes["POST preset"]({ name: "Calmer", message: "Make it calmer.", count: 2 });
    expect(made).toEqual({
      id: expect.any(String),
      name: "Calmer",
      message: "Make it calmer.",
      count: 2,
      source: "project",
    });
    expect((await list()).at(-1)).toEqual(made);
    const changed = await fake.routes["POST preset"]({ id: made.id, name: "Calmer still", message: "Calmer." });
    expect(changed).toEqual({ id: made.id, name: "Calmer still", message: "Calmer.", source: "project" });
    expect(await fake.handle("POST", "delete-preset", { id: made.id })).toEqual({ status: 200, body: {} });
    expect(await list()).toEqual([...BUILTIN_PRESETS, FAKE_PRESET]);
  });

  it("refuses to change or delete a built-in preset, and a bad preset", async () => {
    const { fake } = make();
    const code = async (path: string, body: unknown) => {
      const out = await fake.handle("POST", path, body);
      return [out.status, (out.body as { error: { code: string } }).error.code];
    };
    const id = BUILTIN_PRESETS[0]!.id;
    expect(await code("preset", { id, name: "x", message: "y" })).toEqual([400, "bad_request"]);
    expect(await code("delete-preset", { id })).toEqual([400, "bad_request"]);
    expect(await code("preset", { name: "", message: "y" })).toEqual([400, "bad_request"]);
    expect(await code("preset", { name: "x", message: "y", count: 4 })).toEqual([400, "bad_request"]);
    expect(await code("preset", { id: "p404", name: "x", message: "y" })).toEqual([404, "not_found"]);
    expect(await code("delete-preset", { id: "p404" })).toEqual([404, "not_found"]);
  });

  it("stops a run and says so", async () => {
    const { fake } = make();
    const { run } = await fake.routes["POST ask"]({ message: "x", context });
    await fake.routes["POST stop"]({ run });
    expect(fake.state.running).toEqual([]);
    expect(fake.state.entries.at(-1)?.stopped).toBe(true);
  });
});
