# Onsite

**Onsite: design in your running app.**

Add the Vite plugin, run your dev server, point at elements and ask for a change. An agent makes it in your real components as a take you can switch, keep or skip. Nothing touches your files until you keep a take. Export a prompt for your own coding agent to build the change properly.

> Status: in development. Not published yet.

```ts
// vite.config.ts
import onsite from "@onsite/vite";
import react from "@vitejs/plugin-react";

export default { plugins: [onsite(), react()] };
```

See `AGENTS.md` for how this repository works, and `docs/adr/` for the decisions.
