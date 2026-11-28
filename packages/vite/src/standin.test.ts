import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeAgent } from "@onsite/agent";
import type { CoreEvent, PageContext } from "@onsite/core";
import { afterEach, describe, expect, it } from "vitest";
import { createStandin, standinTools } from "./standin.ts";

const context: PageContext = {
  selection: [],
  page: { route: "/", title: "t", viewport: { w: 1, h: 1 }, scheme: "light", outline: "", text: "", cut: false },
};

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function app() {
  const root = mkdtempSync(join(tmpdir(), "onsite-standin-"));
  dirs.push(root);
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "src/Card.tsx"), "export const Card = () => <div>Card</div>;\n");
  return root;
}

const until = async (f: () => boolean) => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5));
};

describe("createStandin", () => {
  it("runs the agent into a take, shows it on the first write, and keeps it on disk", async () => {
    const root = app();
    const agent = new FakeAgent({
      steps: [
        { text: "Bigger." },
        { tool: "src_edit", input: { path: "src/Card.tsx", old: "Card</div>", new: "Big card</div>" } },
      ],
    });
    const core = createStandin({ root, agent, makeTools: standinTools });
    const events: CoreEvent[] = [];
    core.on((e) => events.push(e));
    const { run } = await core.ask({ message: "Make it big", context });
    await expect(core.ask({ message: "again", context })).rejects.toMatchObject({ code: "busy" });
    await until(() => core.state().running === "");

    const take = `${run}-1`;
    expect(events.map((e) => e.type)).toContain("wrote");
    expect(events.find((e) => e.type === "shown")).toEqual({ type: "shown", take, prev: "", reason: "run" });
    expect(core.shownFiles().get("src/Card.tsx")).toContain("Big card");
    expect(core.take(take)?.writes).toEqual([{ path: "src/Card.tsx", from: 1, to: 1 }]);
    expect(readFileSync(join(root, "src/Card.tsx"), "utf8")).not.toContain("Big");

    events.length = 0;
    const kept = await core.keep(take);
    expect(events.find((e) => e.type === "shown")).toEqual({ type: "shown", take: "", prev: take, reason: "keep" });
    expect(readFileSync(join(root, "src/Card.tsx"), "utf8")).toContain("Big card");

    await core.undo(kept.change);
    expect(readFileSync(join(root, "src/Card.tsx"), "utf8")).not.toContain("Big");
    expect(core.state().takes[0]?.state).toBe("open");
    await core.close();
  });

  it("refuses to show a take that is not open, and skips the shown take", async () => {
    const root = app();
    const agent = new FakeAgent({ steps: [{ tool: "src_write", input: { path: "src/New.tsx", content: "x" } }] });
    const core = createStandin({ root, agent, makeTools: standinTools });
    await expect(core.show("nope")).rejects.toMatchObject({ code: "not_open" });
    const { run } = await core.ask({ message: "Add", context });
    await until(() => core.state().running === "");
    expect(core.state().shown).toBe(`${run}-1`);
    await core.skip(`${run}-1`);
    expect(core.state().shown).toBe("");
    expect(core.state().takes[0]?.state).toBe("skipped");
    await core.close();
  });

  it("refuses a path outside the source folders", async () => {
    const root = app();
    const core = createStandin({ root, agent: new FakeAgent({ steps: [] }), makeTools: standinTools });
    expect(() => core.scope.writable("../x.ts")).toThrow(/Not allowed/);
    expect(() => core.scope.writable("vite.config.ts")).toThrow(/Outside/);
    expect(core.scope.writable("src/a.tsx")).toBe(join(root, "src/a.tsx"));
    await core.close();
  });
});
