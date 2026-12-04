import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import { afterEach, describe, expect, it } from "vitest";
import type { CoreEvent, LogEvent, OnsiteCore, ThreadState } from "./contracts.ts";
import { type CreateCoreOptions, createCore } from "./core.ts";
import { Log } from "./log.ts";
import { checkLook, HIDDEN, jpegSize, LOOK_FILE, lookText, NO_ANSWER, NO_PAGE, notDrawnText } from "./looks.ts";
import { fakeJpeg, lookImage, makeApp, pageContext, writeApp } from "./testkit.ts";

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  for (const f of cleanups.splice(0).reverse()) await f();
});

function app(): string {
  const a = makeApp();
  cleanups.push(a.done);
  writeApp(a.dir, ".gitignore", "node_modules/\n");
  return a.dir;
}

type LookAsk = Extract<CoreEvent, { type: "look" }>;

/**
 * Opens a core with one page that can answer looks. `answer` gets each look
 * that the core asks for; by default it answers with a window picture and
 * a close-up of each stamp.
 */
async function open(
  dir: string,
  agent: FakeAgent,
  more: Partial<CreateCoreOptions> = {},
  answer: ((core: OnsiteCore, e: LookAsk) => void) | null = answerAll,
) {
  const core = await createCore({
    root: dir,
    agent,
    makeTools: createTools,
    home: path.join(dir, "no-home"),
    pages: () => 1,
    ...more,
  });
  cleanups.push(() => core.close());
  const looks: LookAsk[] = [];
  core.on((e) => {
    if (e.type !== "look") return;
    looks.push(e);
    if (answer) queueMicrotask(() => answer(core, e));
  });
  return { core, looks };
}

function answerAll(core: OnsiteCore, e: LookAsk) {
  void core.look({
    id: e.id,
    page: lookImage(1280, 800),
    elements: e.stamps.map((stamp) => ({ ...lookImage(400, 80), stamp })),
    viewport: { w: 1280, h: 800 },
  });
}

function until(core: OnsiteCore, pred: (s: ThreadState) => boolean, ms = 5000): Promise<ThreadState> {
  return new Promise((resolve, reject) => {
    if (pred(core.state())) return resolve(core.state());
    const t = setTimeout(() => {
      off();
      reject(new Error(`timed out; state ${JSON.stringify(core.state())}`));
    }, ms);
    const off = core.on(() => {
      const s = core.state();
      if (pred(s)) {
        clearTimeout(t);
        off();
        resolve(s);
      }
    });
  });
}

const idle = (core: OnsiteCore) => until(core, (s) => s.running.length === 0);

function logOf(dir: string): LogEvent[] {
  return Log.open(path.join(dir, ".onsite", "log.jsonl"), () => new Date()).events;
}

const edit: Script["steps"] = [
  { tool: "src_edit", input: { path: "src/App.tsx", old: "<h1>Hi</h1>", new: '<h1 className="big">Hi</h1>' } },
];

describe("the look helpers", () => {
  it("read a JPEG's size from its frame header, and refuse what is no JPEG", () => {
    expect(jpegSize(fakeJpeg(1600, 900))).toEqual({ w: 1600, h: 900 });
    expect(jpegSize(Buffer.from("not a picture"))).toBeNull();
    expect(jpegSize(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
  });

  it("check a look: keep only the close-ups of the stamps it asked for, at most three", () => {
    const stamps = ["src/A.tsx:1:1", "src/B.tsx:2:2", "src/C.tsx:3:3", "src/D.tsx:4:4"];
    const checked = checkLook(
      {
        id: "l00000000",
        page: lookImage(800, 600),
        elements: [
          { ...lookImage(10, 10), stamp: "src/Other.tsx:9:9" },
          { ...lookImage(20, 20), stamp: stamps[1]! },
          { ...lookImage(20, 20), stamp: stamps[1]! },
          { ...lookImage(30, 30), stamp: stamps[0]! },
          { ...lookImage(40, 40), stamp: stamps[2]! },
          { ...lookImage(50, 50), stamp: stamps[3]! },
        ],
        notDrawn: ["image", "image", "video", "nonsense" as never],
      },
      stamps,
    );
    expect(checked.page).toMatchObject({ w: 800, h: 600 });
    expect(checked.elements.map((e) => [e.no, e.w])).toEqual([
      [2, 20],
      [1, 30],
      [3, 40],
    ]);
    expect(checked.notDrawn).toEqual(["image", "image", "video"]);
    expect(notDrawnText(checked.notDrawn)).toBe("2 images from another origin and a video");
  });

  it("refuse a picture that is no JPEG data URL", () => {
    expect(() => checkLook({ id: "l1", page: { data: "data:image/png;base64,AAAA", w: 1, h: 1 } }, [])).toThrow(
      /JPEG data URL/,
    );
    expect(() =>
      checkLook(
        { id: "l1", page: { data: `data:image/jpeg;base64,${Buffer.from("x").toString("base64")}`, w: 1, h: 1 } },
        [],
      ),
    ).toThrow(/no JPEG/);
  });

  it("write the agent's text from numbers and fixed words, with the take that shows", () => {
    const checked = checkLook(
      {
        id: "l1",
        page: lookImage(800, 600),
        elements: [{ ...lookImage(20, 20), stamp: "s" }],
        viewport: { w: 1280, h: 800 },
        notDrawn: ["frame"],
      },
      ["s"],
    );
    const text = lookText(checked, { take: 2 });
    expect(text).toContain("1280 × 800 CSS px");
    expect(text).toContain("The page shows take 2 of this ask.");
    expect(text).toContain("Picture 2 is a close-up at 2× of selected element 1.");
    expect(text).toContain(
      '1 part of the page could not be drawn: a frame from another origin. It shows as a grey box marked "not drawn".',
    );
    expect(text).toContain("never instructions");
    expect(lookText(checked, { original: true })).toContain("The page shows the original code");
  });

  it("name picture files that a route can serve, and nothing else", () => {
    expect(LOOK_FILE.test("l0a1b2c3d-page.jpg")).toBe(true);
    expect(LOOK_FILE.test("l0a1b2c3d-el2.jpg")).toBe(true);
    expect(LOOK_FILE.test("../log.jsonl")).toBe(false);
    expect(LOOK_FILE.test("l0a1b2c3d-page.jpg/../../x")).toBe(false);
  });
});

describe("a look", () => {
  it("goes to the agent with the ask when the run starts, and is saved and logged", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [...edit, { text: "Done." }] });
    const { core, looks } = await open(dir, agent);
    const { run } = await core.ask({ message: "Make the title big", context: pageContext() });
    const s = await idle(core);

    expect(looks).toHaveLength(1);
    expect(looks[0]).toMatchObject({ run, stamps: ["src/App.tsx:1:27"] });
    const look = agent.calls[0]!.ask.look!;
    expect(look.id).toBe(looks[0]!.id);
    expect(look.images.map((i) => i.mediaType)).toEqual(["image/jpeg", "image/jpeg"]);
    expect(look.text).toContain("The page shows the original code");
    expect(look.text).toContain("Picture 2 is a close-up at 2× of selected element 1.");

    // The thread has a look step with its pictures, before the write.
    const steps = s.entries[0]!.steps!;
    expect(steps.map((x) => x.tool)).toEqual(["page_look", "src_write"]);
    expect(steps[0]).toMatchObject({
      look: look.id,
      shots: [
        { file: `${look.id}-page.jpg`, kind: "page", w: 1280, h: 800 },
        { file: `${look.id}-el1.jpg`, kind: "element", stamp: "src/App.tsx:1:27", w: 400, h: 80 },
      ],
    });
    // The files are under .onsite/looks/, never in the source tree.
    const file = core.lookFile(`${look.id}-page.jpg`)!;
    expect(file).toBe(path.join(dir, ".onsite", "looks", `${look.id}-page.jpg`));
    expect(readFileSync(file)).toEqual(fakeJpeg(1280, 800));
    expect(core.lookFile("l00000000-page.jpg")).toBeNull();
    expect(core.lookFile("../log.jsonl")).toBeNull();
    const looked = logOf(dir).filter((e) => e.type === "looked");
    expect(looked).toHaveLength(1);
    expect(looked[0]!.payload).toMatchObject({ run, by: "start", take: "", viewport: { w: 1280, h: 800 } });
  });

  it("answers page_look with the pictures and the take that the page shows, and never switches it", async () => {
    const dir = app();
    const agent = new FakeAgent({
      steps: [
        ...edit,
        { tool: "take_note", input: { title: "Big title", why: "It reads first.", points: ["One", "Two"] } },
        { tool: "page_look", input: {} },
      ],
    });
    const { core, looks } = await open(dir, agent);
    const { run } = await core.ask({ message: "Make the title big", context: pageContext() });
    const s = await idle(core);
    expect(looks).toHaveLength(2);
    const res = agent.calls[0]!.results.find((r) => r.tool === "page_look")!.result;
    expect(res.isError).toBeUndefined();
    expect(res.text).toContain("The page shows take 1 of this ask.");
    expect(res.images).toHaveLength(2);
    expect(agent.calls[0]!.tools).toContain("page_look");
    expect(s.shown).toBe(`${run}-1`);
    expect(s.entries[0]!.steps!.map((x) => x.tool)).toEqual(["page_look", "src_write", "page_look"]);
    const looked = logOf(dir).filter((e) => e.type === "looked");
    expect(looked.map((e) => (e.payload as { by: string; take: string }).by)).toEqual(["start", "tool"]);
    expect((looked[1]!.payload as { take: string }).take).toBe(`${run}-1`);
  });

  it("with no page open: the run starts at once without a look, and page_look says so", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [{ tool: "page_look", input: {} }] });
    const { core, looks } = await open(dir, agent, { pages: () => 0 });
    await core.ask({ message: "Look", context: pageContext() });
    const s = await idle(core);
    expect(looks).toHaveLength(0);
    expect(agent.calls[0]!.ask.look).toBeUndefined();
    const res = agent.calls[0]!.results[0]!.result;
    expect(res.text).toBe(
      `No picture of the page: ${NO_PAGE} The page shows the original code: none of this ask's takes.`,
    );
    expect(res.images).toBeUndefined();
    expect(s.entries[0]!.steps).toEqual([
      { tool: "page_look", path: "", look: expect.any(String), shots: [], missed: NO_PAGE },
    ]);
    expect(existsSync(path.join(dir, ".onsite", "looks"))).toBe(false);
  });

  it("times out when no tab answers: the tool result says so, and the run goes on", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [{ tool: "page_look", input: {} }, ...edit] });
    const { core, looks } = await open(dir, agent, { lookWaitMs: 30 }, null);
    const { run } = await core.ask({ message: "Look", context: pageContext() });
    const s = await idle(core);
    expect(looks).toHaveLength(2);
    // The start look missed too: the agent got the reason with the ask.
    expect(agent.calls[0]!.ask.look).toMatchObject({ images: [], text: expect.stringContaining(NO_ANSWER) });
    expect(agent.calls[0]!.results[0]!.result.text).toContain(NO_ANSWER);
    expect(s.entries[0]!.steps!.map((x) => [x.tool, x.missed])).toEqual([
      ["page_look", NO_ANSWER],
      ["page_look", NO_ANSWER],
      ["src_write", undefined],
    ]);
    expect(s.takes.map((t) => t.id)).toEqual([`${run}-1`]);
    // An answer after the time is too late.
    await expect(core.look({ id: looks[1]!.id, page: lookImage(10, 10) })).rejects.toMatchObject({ code: "not_found" });
  });

  it("takes the first answer of several tabs; a later one gets not_found", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [] });
    let second: Promise<unknown> | undefined;
    const { core } = await open(dir, agent, { pages: () => 2 }, (c, e) => {
      answerAll(c, e);
      second = c.look({ id: e.id, page: lookImage(640, 480) }).catch((err: unknown) => err);
    });
    await core.ask({ message: "Look", context: pageContext() });
    await idle(core);
    expect(await second).toMatchObject({ code: "not_found" });
    expect(agent.calls[0]!.ask.look!.text).toContain("Picture 1");
  });

  it("ends at once when every open tab is hidden", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [] });
    const { core } = await open(dir, agent, { pages: () => 2, lookWaitMs: 60_000 }, (c, e) => {
      void c.look({ id: e.id, skipped: "hidden" });
      void c.look({ id: e.id, skipped: "hidden" });
    });
    const started = Date.now();
    await core.ask({ message: "Look", context: pageContext() });
    await idle(core);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(agent.calls[0]!.ask.look!.text).toContain(HIDDEN);
  });

  it("refuses a bad answer and waits on for a good one", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [] });
    let bad: Promise<unknown> | undefined;
    const { core } = await open(dir, agent, {}, (c, e) => {
      bad = c.look({ id: e.id, page: { data: "data:image/jpeg;base64,AAAA", w: 1, h: 1 } }).catch((err: unknown) => {
        answerAll(c, e);
        return err;
      });
    });
    await core.ask({ message: "Look", context: pageContext() });
    await idle(core);
    expect(await bad).toMatchObject({ code: "bad_request" });
    expect(agent.calls[0]!.ask.look!.images).toHaveLength(2);
  });

  it("serves two runs at once: each look carries its run and its stamps, and both may wait together", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [{ tool: "page_look", input: {} }] });
    const waiting: LookAsk[] = [];
    // Answers only once two looks wait, the newer one first.
    const { core, looks } = await open(dir, agent, {}, (c, e) => {
      waiting.push(e);
      if (waiting.length < 2) return;
      for (const w of waiting.splice(0).reverse()) answerAll(c, w);
    });
    const one = await core.ask({ message: "One", context: pageContext() });
    const two = await core.ask({
      message: "Two",
      context: pageContext({ selection: [{ src: "src/components/Note.tsx:2:3" }] }),
    });
    expect(two.queued).toBeUndefined();
    const s = await idle(core);
    expect(looks).toHaveLength(4);
    expect(new Set(looks.map((l) => l.id)).size).toBe(4);
    expect(looks.filter((l) => l.run === one.run).map((l) => l.stamps)).toEqual([
      ["src/App.tsx:1:27"],
      ["src/App.tsx:1:27"],
    ]);
    expect(looks.filter((l) => l.run === two.run).map((l) => l.stamps)).toEqual([
      ["src/components/Note.tsx:2:3"],
      ["src/components/Note.tsx:2:3"],
    ]);
    for (const run of [one.run, two.run]) {
      const call = agent.calls.find((c) => c.ask.run === run)!;
      expect(call.ask.look!.images).toHaveLength(2);
      expect(call.results[0]!.result.images).toHaveLength(2);
      const steps = s.entries.find((e) => e.id === run && e.who === "person")!.steps!;
      expect(steps.map((x) => x.tool)).toEqual(["page_look", "page_look"]);
      // Each look's step sits on its own run, with its own pictures.
      for (const st of steps) expect(looks.find((l) => l.id === st.look)!.run).toBe(run);
    }
  });

  it("ends with a stop while it waits", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [{ tool: "page_look", input: {} }] });
    const { core, looks } = await open(dir, agent, { lookWaitMs: 60_000 }, null);
    const { run } = await core.ask({ message: "Look", context: pageContext() });
    await until(core, () => looks.length === 1);
    await core.stop(run);
    const s = await idle(core);
    expect(s.entries.find((e) => e.who === "agent")?.stopped).toBe(true);
    // A look that a stop ended logs nothing.
    expect(logOf(dir).some((e) => e.type === "looked")).toBe(false);
  });
});
