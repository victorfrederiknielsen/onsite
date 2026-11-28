// The Vite versions that the real-server tests run against. Test-only.

import react from "@vitejs/plugin-react";
import { createServer, type InlineConfig, type ViteDevServer } from "vite";

export interface ViteVersion {
  name: string;
  createServer: (c: InlineConfig) => Promise<ViteDevServer>;
  react: () => unknown;
}

export const VERSIONS: ViteVersion[] = [{ name: "latest", createServer, react: () => react() }];
