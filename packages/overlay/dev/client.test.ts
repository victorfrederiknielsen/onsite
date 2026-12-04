// @vitest-environment happy-dom
import type { PageContext, ThreadState, WsEventName, WsEvents } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { connect, httpClient, RouteError } from "../src/client.ts";
import { FakeHot, FakeOnsite, fakeFetch } from "./fake-server.ts";

const context: PageContext = {
  selection: [],
  page: { route: "/", title: "t", viewport: { w: 1, h: 1 }, scheme: "light", outline: "", text: "", cut: false },
};

const until = async (f: () => boolean) => {
  for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 5));
};

function setup() {
  const hot = new FakeHot();
  const fake = new FakeOnsite(<E extends WsEventName>(event: E, data: WsEvents[E]) => hot.emit(event, data), 2);
  const client = httpClient({ fetch: fakeFetch(fake) });
  return { hot, fake, client };
}

describe("httpClient", () => {
  it("calls the routes with their contract types", async () => {
    const { client, fake } = setup();
    const state = await client.call("GET state", {});
    expect(state.entries).toEqual([]);
    const { run } = await client.call("POST ask", { message: "Budget", count: 2, context });
    await until(() => fake.state.running.length === 0);
    const diff = await client.call("GET diff", { take: `${run}-1`, path: "src/components/ProjectCard.tsx" });
    expect(diff.path).toBe("src/components/ProjectCard.tsx");
    const prefs = await client.call("POST prefs", { scheme: "dark" });
    expect(prefs.scheme).toBe("dark");
  });

  it("throws a RouteError with the ErrorBody's code", async () => {
    const { client } = setup();
    const err = await client.call("POST keep", { take: "nope" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RouteError);
    expect(err).toMatchObject({ code: "not_open", status: 409, message: "That take is not open." });
  });

  it("sends a GET's request as query parameters", async () => {
    const seen: string[] = [];
    const client = httpClient({
      fetch: async (input) => {
        seen.push(String(input));
        return new Response("{}", { status: 200 });
      },
    });
    await client.call("GET diff", { take: "r1-1", path: "src/a b.tsx" });
    expect(seen).toEqual(["/__onsite/diff?take=r1-1&path=src%2Fa+b.tsx"]);
  });
});

describe("connect", () => {
  it("reads the state at once, follows the events, and reads again on reconnect", async () => {
    const { client, hot, fake } = setup();
    const states: ThreadState[] = [];
    const texts: string[] = [];
    let flashes = 0;
    connect(client, hot, {
      state: (s) => states.push(s),
      text: (e) => texts.push(e.text),
      flash: () => flashes++,
      afterUpdate: () => {},
    });
    await until(() => states.length === 1);
    expect(states[0]?.seq).toBe(0);
    await client.call("POST ask", { message: "Budget", context });
    await until(() => fake.state.running.length === 0);
    expect(states.at(-1)?.running).toEqual([]);
    expect(states.at(-1)?.takes).toHaveLength(1);
    expect(texts.at(-1)).toContain("budget");
    expect(flashes).toBeGreaterThan(0);
    const before = states.length;
    hot.emit("vite:ws:connect");
    await until(() => states.length > before);
    expect(states.at(-1)?.seq).toBe(fake.state.seq);
  });

  it("drops a state older than one already seen", async () => {
    const { client, hot } = setup();
    const seqs: number[] = [];
    connect(client, hot, { state: (s) => seqs.push(s.seq), text() {}, flash() {}, afterUpdate() {} });
    await until(() => seqs.length === 1);
    hot.emit("onsite:state", { entries: [], takes: [], comments: [], shown: "", running: [], seq: 5 });
    hot.emit("onsite:state", { entries: [], takes: [], comments: [], shown: "", running: [], seq: 3 });
    expect(seqs).toEqual([0, 5]);
  });

  it("restores the reply so far after a reload", async () => {
    const { client, fake } = setup();
    await client.call("POST ask", { message: "Budget", context });
    await until(() => (fake.state.live?.[0]?.text ?? "").length > 0);
    // A reload: a new connection reads the state with the live reply.
    const states: ThreadState[] = [];
    connect(client, new FakeHot(), { state: (s) => states.push(s), text() {}, flash() {}, afterUpdate() {} });
    await until(() => states.length === 1);
    expect(states[0]?.live?.[0]?.text).toContain("budget");
    fake.close();
  });
});
