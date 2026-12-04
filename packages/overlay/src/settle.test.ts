// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { SETTLE_MAX_MS, SETTLE_QUIET_MS, settle } from "./settle.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

afterEach(() => {
  document.body.replaceChildren();
});

describe("the wait before a look", () => {
  it("waits about 400 ms and at most 3 s by default", () => {
    expect(SETTLE_QUIET_MS).toBe(400);
    expect(SETTLE_MAX_MS).toBe(3000);
  });

  it("ends once the app has not changed for the quiet time", async () => {
    const started = Date.now();
    expect(await settle(null, { quietMs: 40, maxMs: 1000 })).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(35);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("waits while the app still loads: each change starts the quiet time again", async () => {
    const main = document.createElement("main");
    main.textContent = "Loading…";
    document.body.append(main);
    const started = Date.now();
    const done = settle(null, { quietMs: 60, maxMs: 2000 });
    // The skeleton changes every 30 ms for 300 ms, then the data is there.
    for (let i = 0; i < 10; i++) {
      await sleep(30);
      main.textContent = `Loading ${i}`;
    }
    main.textContent = "Budget €42,000";
    expect(await done).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(300);
  });

  it("draws anyway after the longest wait when the app never settles", async () => {
    const ticker = document.createElement("div");
    document.body.append(ticker);
    const t = setInterval(() => {
      ticker.dataset.n = String(Date.now());
    }, 10);
    const started = Date.now();
    expect(await settle(null, { quietMs: 60, maxMs: 200 })).toBe(false);
    clearInterval(t);
    expect(Date.now() - started).toBeGreaterThanOrEqual(190);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("does not count changes in Onsite's own host", async () => {
    const host = document.createElement("onsite-overlay");
    const inner = document.createElement("div");
    host.append(inner);
    document.documentElement.append(host);
    const t = setInterval(() => {
      inner.textContent = String(Date.now());
      host.dataset.scheme = String(Date.now());
    }, 10);
    const settled = await settle(host, { quietMs: 60, maxMs: 1000 });
    clearInterval(t);
    host.remove();
    expect(settled).toBe(true);
  });
});
