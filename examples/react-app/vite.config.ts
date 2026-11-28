import onsite from "@onsite/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // onsite() comes first: it stamps the JSX before the React plugin compiles it.
  plugins: [onsite(), react()],
  server: { port: 5199, strictPort: true },
});
