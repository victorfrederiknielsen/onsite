// Makes sure npm has a login before a publish. Without one, npm refuses the
// publish of a scoped package with "404 Not Found", which hides the cause.
// Used by scripts/release.mjs and scripts/release-all.mjs.

import { execFileSync } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";

/** The npm user name, or null when npm has no valid login. */
export function npmUser(cwd) {
  try {
    return execFileSync(npm, ["whoami"], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}

/**
 * Returns the npm user name. When npm has no valid login, runs `npm login`
 * in this terminal (npm opens the browser) and checks again.
 * Exits the process when there is still no login.
 */
export function ensureLogin(cwd) {
  const user = npmUser(cwd);
  if (user) return user;
  console.log("\nOnsite: npm has no valid login on this machine. Starting `npm login`…");
  try {
    execFileSync(npm, ["login"], { cwd, stdio: "inherit" });
  } catch {
    // npm printed its own error.
  }
  const after = npmUser(cwd);
  if (!after) {
    console.error("Onsite: still no npm login. Run `npm login`, then run the release again.");
    process.exit(1);
  }
  return after;
}
