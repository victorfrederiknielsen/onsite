// The plugin's edges: off, build, the published overlay, a core that fails
// to start, and closing.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTools, FakeAgent } from "@onsite/agent";
import type { OnsiteCore } from "@onsite/core";
import { createCore } from "@onsite/core";
import { createServer, resolveConfig, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pluginVersion } from "./core.ts";
import onsite from "./index.ts";
import { createPlugin, type Internal } from "./plugin.ts";

const here = dirname(fileURLToPath(import.meta.url));
let root = "";

beforeAll(() => {
  root = mkdtempSync(join(here, "..", ".test-plugin-"));
  mkdirSync(join(root, "src"));
  writeFileSync(
    join(root, "index.html"),
    '<!doctype html><html><body><script type="module" src="/src/a.ts"></script></body></html>',
  );
  writeFileSync(join(root, "src/a.ts"), "export const a = 1;\n");
  writeFileSync(join(root, "overlay.js"), "console.log('the bundled overlay');\n");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const realCore = () => createCore({ root, agent: new FakeAgent({ steps: [] }), makeTools: createTools });

async function serve(internal: Internal): Promise<{ server: ViteDevServer; app: string }> {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    cacheDir: join(root, ".vite"),
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [createPlugin({}, internal)],
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  await server.listen();
  return { server, app: `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}` };
}

describe("onsite()", () => {
  it("does nothing with enabled: false", () => {
    const p = onsite({ enabled: false });
    expect(Object.keys(p)).toEqual(["name"]);
  });

  it("is a serve-only plugin that runs before the JSX transform", async () => {
    const p = onsite();
    expect(p.apply).toBe("serve");
    expect(p.enforce).toBe("pre");
    const build = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [onsite()] }, "build");
    expect(build.plugins.some((x) => x.name === "onsite")).toBe(false);
    const dev = await resolveConfig({ root, configFile: false, logLevel: "silent", plugins: [onsite()] }, "serve");
    expect(dev.plugins.some((x) => x.name === "onsite")).toBe(true);
  });

  it("serves the bundled overlay in published mode", async () => {
    const { server, app } = await serve({ core: realCore, overlayFile: join(root, "overlay.js") });
    try {
      const res = await fetch(`${app}/__onsite/overlay.js`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toMatch(/javascript/);
      expect(await res.text()).toContain("the bundled overlay");
    } finally {
      await server.close();
    }
  });

  it("keeps the app running when the core fails to start, and says so on every route", async () => {
    const { server, app } = await serve({
      core: () => {
        throw new Error("the log is broken");
      },
    });
    try {
      expect((await fetch(`${app}/src/a.ts`)).status).toBe(200);
      const res = await fetch(`${app}/__onsite/state`, { headers: { "Sec-Fetch-Site": "same-origin" } });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: { code: "internal", message: "the log is broken" } });
    } finally {
      await server.close();
    }
  });

  it("reads its own version from @useonsite/vite's package.json, for info", () => {
    const pkg = JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8")) as { name: string; version: string };
    expect(pkg.name).toBe("@useonsite/vite");
    expect(pluginVersion()).toBe(pkg.version);
  });

  it("closes the core when the dev server closes", async () => {
    let closed = 0;
    const core: OnsiteCore = await realCore();
    const close = core.close.bind(core);
    core.close = async () => {
      closed++;
      await close();
    };
    const { server } = await serve({ core: () => core });
    await server.close();
    expect(closed).toBe(1);
  });
});

describe("the stamp of a component from a package, through Vite's resolver", () => {
  let app = "";

  beforeAll(() => {
    app = mkdtempSync(join(here, "..", ".test-stamp-"));
    mkdirSync(join(app, "src/ui"), { recursive: true });
    mkdirSync(join(app, "node_modules/fixture-ui"), { recursive: true });
    writeFileSync(
      join(app, "node_modules/fixture-ui/package.json"),
      JSON.stringify({ name: "fixture-ui", type: "module", main: "index.js" }),
    );
    writeFileSync(join(app, "node_modules/fixture-ui/index.js"), "export const Fancy = () => null;\n");
    writeFileSync(join(app, "src/ui/Card.tsx"), "export const Card = () => null;\n");
    writeFileSync(
      join(app, "src/App.tsx"),
      [
        'import { Fancy } from "fixture-ui";',
        'import { Card } from "@/ui/Card";',
        "export const App = () => (",
        "  <main>",
        "    <Fancy />",
        "    <Card />",
        "  </main>",
        ");",
        "",
      ].join("\n"),
    );
  });
  afterAll(() => rmSync(app, { recursive: true, force: true }));

  /** The served code of src/App.tsx, with these options. */
  const served = async (opts: { stampPackages?: boolean }) => {
    const server = await createServer({
      root: app,
      configFile: false,
      logLevel: "silent",
      cacheDir: join(app, ".vite"),
      optimizeDeps: { noDiscovery: true, include: [] },
      resolve: { alias: { "@": join(app, "src") } },
      plugins: [
        createPlugin(opts, {
          core: () => createCore({ root: app, agent: new FakeAgent({ steps: [] }), makeTools: createTools }),
        }),
      ],
      server: { middlewareMode: true, ws: false },
    });
    try {
      return (await server.transformRequest("/src/App.tsx"))!.code;
    } finally {
      await server.close();
    }
  };

  it("stamps a package's component, and not one that an alias resolves into a source folder", async () => {
    const code = await served({});
    expect(code).toContain("src/App.tsx:4:3"); // <main>
    expect(code).toContain("src/App.tsx:5:5"); // <Fancy>, from node_modules
    expect(code).not.toContain("src/App.tsx:6:5"); // <Card>, from @/ui/Card in src
  });

  it("stamps host elements only with stampPackages: false", async () => {
    const code = await served({ stampPackages: false });
    expect(code).toContain("src/App.tsx:4:3");
    expect(code).not.toContain("src/App.tsx:5:5");
  });
});
