// Types for reset.mjs, so TypeScript files can import it.

export declare class NotGitError extends Error {}

export interface ResetResult {
  /** Tracked files under src/ that the reset brought back to HEAD, relative to the app folder. */
  restored: string[];
  /** Untracked files under src/ that the reset deleted, relative to the app folder. */
  deleted: string[];
  /** True when the reset deleted .onsite/. */
  onsite: boolean;
}

export declare function resetPlayground(appDir: string): ResetResult;

export declare function describeReset(r: ResetResult): string[];
