// The stamps survive the React Compiler. The compiler runs in two ways with
// the latest React plugin: as `babel-plugin-react-compiler` through
// `@rolldown/plugin-babel` (`reactCompilerPreset`), and as the React
// plugin's own `compiler: true` (`oxc-transform-react`). Each test reads the
// module that Vite serves.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FakeAgent } from "@onsite/agent";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { createServer, type PluginOption } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPlugin } from "./plugin.ts";
import { createStandin, standinTools } from "./standin.ts";

const here = dirname(fileURLToPath(import.meta.url));

const card = [
  "import { useState } from 'react';",
  "export function Card({ title }: { title: string }) {",
  "  const [n, setN] = useState(0);",
  "  return (",
  '    <div className="card">',
  "      <h2>{title}</h2>",
  '      <button type="button" onClick={() => setN(n + 1)}>{n}</button>',
  "    </div>",
  "  );",
  "}",
  "",
].join("\n");

let root = "";
beforeAll(() => {
  root = mkdtempSync(join(here, "..", ".test-compiler-"));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "index.html"), "<!doctype html><html><body></body></html>");
  writeFileSync(join(root, "src/Card.tsx"), card);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

async function served(plugins: (onsite: PluginOption) => PluginOption[]): Promise<string> {
  const core = createStandin({ root, agent: new FakeAgent({ steps: [] }), makeTools: standinTools });
  const onsite = createPlugin({}, { core: () => core });
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    cacheDir: join(root, ".vite"),
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: plugins(onsite),
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  try {
    return (await server.environments.client.transformRequest("/src/Card.tsx"))?.code ?? "";
  } finally {
    await server.close();
  }
}

const compiled = (code: string) => {
  // The compiler's memo cache.
  expect(code).toMatch(/compiler-runtime/);
  // The stamps, on the host elements, after the compiler.
  expect(code).toContain('"src/Card.tsx:5:5"');
  expect(code).toContain('"src/Card.tsx:6:7"');
  expect(code).toContain('"src/Card.tsx:7:7"');
  expect(code).toContain('"data-onsite-comp": "Card"');
};

describe("the stamps with the React Compiler", () => {
  it("survive babel-plugin-react-compiler through @rolldown/plugin-babel", async () => {
    compiled(await served((onsite) => [onsite, react(), babel({ presets: [reactCompilerPreset()] })]));
  });

  it("survive the React plugin's own compiler, with onsite() first or last", async () => {
    compiled(await served((onsite) => [onsite, react({ compiler: true })]));
    compiled(await served((onsite) => [react({ compiler: true }), onsite]));
  });
});
