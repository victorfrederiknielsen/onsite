import type { PageContext, WsEventName, WsEvents } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { FakeOnsite } from "./fake-server.ts";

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
    await until(() => fake.state.running === "");
    expect(fake.state.takes.map((t) => t.id)).toEqual([`${run}-1`, `${run}-2`]);
    expect(fake.state.shown).toBe(`${run}-1`);
    expect(sent.some((s) => s.event === "onsite:text")).toBe(true);
    expect(sent.some((s) => s.event === "onsite:flash")).toBe(true);
    expect(fake.state.entries.at(-1)?.takes).toEqual([1, 2]);
  });
  it("keeps, then undoes", async () => {
    const { fake } = make();
    const { run } = await fake.routes["POST ask"]({ message: "x", context });
    await until(() => fake.state.running === "");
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
  it("stops a run and says so", async () => {
    const { fake } = make();
    const { run } = await fake.routes["POST ask"]({ message: "x", context });
    await fake.routes["POST stop"]({ run });
    expect(fake.state.running).toBe("");
    expect(fake.state.entries.at(-1)?.stopped).toBe(true);
  });
});
