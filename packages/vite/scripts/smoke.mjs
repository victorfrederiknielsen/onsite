// Proves the packed @useonsite/vite in a fresh app: `npm run check:pack`.
//
// It packs the plugin (scripts/pack.mjs), makes a small Vite and React app
// in a temporary folder, installs the tarball there from the npm cache
// only (--offline), starts the app's dev server and checks that:
// - the page loads the overlay script,
// - the overlay script is served,
// - the app's JSX carries the source stamps,
// - a route under /__onsite/ answers,
// - the side-by-side page loads the overlay script, which can draw it.
// It needs no model. It installs from the npm cache only, and uses the
// network only for a package that the cache misses. Run it before a publish.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const pkgDir = fileURLToPath(new URL("..", import.meta.url));
const repo = path.resolve(pkgDir, "../..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
// The exact version that the repository has installed, so its tarball is in
// the npm cache. A range such as "^8.4.0" lets an offline install pick a newer
// version that npm knows of but never downloaded, and fail.
const version = (file, name) => {
  for (const dir of [path.dirname(path.join(repo, file)), repo]) {
    try {
      return JSON.parse(readFileSync(path.join(dir, "node_modules", name, "package.json"), "utf8")).version;
    } catch {
      // Not installed in this folder: try the next.
    }
  }
  const p = JSON.parse(readFileSync(path.join(repo, file), "utf8"));
  return p.dependencies?.[name] ?? p.devDependencies?.[name];
};

const tarball = execFileSync(process.execPath, [path.join(pkgDir, "scripts/pack.mjs")], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
})
  .trim()
  .split("\n")
  .at(-1);

const app = mkdtempSync(path.join(tmpdir(), "onsite-smoke-"));
let server;
let failed = false;
try {
  mkdirSync(path.join(app, "src"));
  writeFileSync(
    path.join(app, "package.json"),
    JSON.stringify(
      {
        name: "onsite-smoke",
        private: true,
        type: "module",
        dependencies: {
          "@useonsite/vite": `file:${tarball}`,
          "@vitejs/plugin-react": version("package.json", "@vitejs/plugin-react"),
          react: version("examples/react-app/package.json", "react"),
          "react-dom": version("examples/react-app/package.json", "react-dom"),
          vite: version("package.json", "vite"),
        },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    path.join(app, "vite.config.js"),
    'import onsite from "@useonsite/vite";\nimport react from "@vitejs/plugin-react";\nexport default { plugins: [onsite(), react()] };\n',
  );
  writeFileSync(
    path.join(app, "index.html"),
    '<!doctype html><html><head><title>Smoke</title></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>\n',
  );
  writeFileSync(
    path.join(app, "src/main.jsx"),
    'import { createRoot } from "react-dom/client";\ncreateRoot(document.getElementById("root")).render(<h1>Smoke test</h1>);\n',
  );

  try {
    execFileSync(npm, ["install", "--offline", "--no-audit", "--no-fund", "--loglevel=silent"], {
      cwd: app,
      stdio: "inherit",
    });
  } catch {
    // The plugin's own dependencies are ranges: the cache may miss the newest match.
    console.log("Onsite: the npm cache misses a package; installing with the network for what it misses.");
    execFileSync(npm, ["install", "--prefer-offline", "--no-audit", "--no-fund", "--loglevel=error"], {
      cwd: app,
      stdio: "inherit",
    });
  }

  const vite = await import(pathToFileURL(path.join(app, "node_modules/vite/dist/node/index.js")).href);
  server = await vite.createServer({ root: app, logLevel: "error", server: { port: 0, host: "127.0.0.1" } });
  await server.listen();
  const base = server.resolvedUrls.local[0].replace(/\/$/, "");
  const get = async (p, headers = {}) => {
    const r = await fetch(base + p, { headers });
    return { status: r.status, text: await r.text() };
  };

  const checks = [];
  const check = (name, ok) => {
    checks.push(name);
    if (!ok) throw new Error(`smoke check failed: ${name}`);
  };
  const page = await get("/");
  check("the page loads the overlay script", page.status === 200 && page.text.includes("/__onsite/overlay.js"));
  const overlay = await get("/__onsite/overlay.js");
  check("the overlay script is served", overlay.status === 200 && overlay.text.length > 10_000);
  const main = await get("/src/main.jsx");
  check("the JSX carries source stamps", main.status === 200 && main.text.includes("data-onsite-src"));
  const state = await get("/__onsite/state", { Origin: base, "Sec-Fetch-Site": "same-origin" });
  check("a route answers", state.status === 200 && Array.isArray(JSON.parse(state.text).entries));
  const studio = await get("/__onsite/studio?path=/", { "Sec-Fetch-Site": "none", "Sec-Fetch-Dest": "document" });
  check(
    "the side-by-side page loads the overlay script",
    studio.status === 200 && studio.text.includes("data-onsite-studio") && studio.text.includes("/__onsite/overlay.js"),
  );
  check("the overlay script draws the side-by-side page", overlay.text.includes("onsite-studio"));
  for (const c of checks) console.log(`ok  ${c}`);
  console.log(`The packed plugin works in a fresh app: ${path.basename(tarball)}`);
} catch (e) {
  failed = true;
  console.error(e instanceof Error ? e.message : e);
} finally {
  await server?.close();
  rmSync(app, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
