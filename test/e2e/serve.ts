// A dev server in its own process, for the crash tests: a test can kill it
// with SIGKILL and start it again on the same folder and port.
//
//   node test/e2e/serve.ts <root> <port>
//
// - ONSITE_E2E_SCRIPT: a JSON file with the fake agent's script, read at each ask.
// - ONSITE_E2E_HANG_KEEP: a file. When a keep stops serving its take (after
//   the core logs `changing`, before any file is written), the process
//   writes this file and hangs, so the test can kill it in the middle of
//   the keep.
//
// It prints "ready" when the server listens.

import { readFileSync, writeFileSync } from "node:fs";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import { createCore } from "@onsite/core";
import { createPlugin } from "@useonsite/vite/internal";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const [root = "", port = "0"] = process.argv.slice(2);
const scriptFile = process.env.ONSITE_E2E_SCRIPT ?? "";
const hangFile = process.env.ONSITE_E2E_HANG_KEEP ?? "";

const agent = new FakeAgent((): Script => JSON.parse(readFileSync(scriptFile, "utf8")) as Script);
const core = await createCore({ root, agent, makeTools: createTools });
if (hangFile) {
  core.on((e) => {
    if (e.type === "shown" && e.reason === "keep") {
      writeFileSync(hangFile, "hung");
      for (;;) {
        // Hang here until the test kills the process.
      }
    }
  });
}

const server = await createServer({
  root,
  configFile: false,
  logLevel: "silent",
  cacheDir: `${root}/.vite`,
  plugins: [createPlugin({}, { core: () => core }), react()],
  server: { host: "127.0.0.1", port: Number(port), strictPort: true },
});
await server.listen();
console.log("ready");
