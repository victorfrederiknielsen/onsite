import onsite from "@useonsite/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { playground } from "./playground.ts";

export default defineConfig({
  // onsite() comes first: it stamps the JSX before the React plugin compiles it.
  // playground() serves "Reset playground" in Ledgerly's sidebar (see README.md).
  plugins: [onsite(), playground(), react()],
  server: { port: 5199, strictPort: true },
});
