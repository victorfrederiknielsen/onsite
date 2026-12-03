// The published form of the package's manifest (T-006). In the workspace,
// `exports` points at the TypeScript source, so `npm run dev` and the tests
// need no build. `scripts/pack.mjs` builds the package, writes this form
// into a separate staging folder with the files to publish, and packs it
// there. The workspace's package.json never changes, so a failed pack
// leaves nothing to restore. Not part of the plugin's bundle.

/** The fields of package.json that the published form reads. */
export interface Manifest {
  name: string;
  version: string;
  [key: string]: unknown;
}

/** The fields that only the workspace needs: they never reach the tarball. */
const WORKSPACE_ONLY = ["devDependencies", "scripts", "workspaces"];

/** The exports of the published package: the built plugin and its types. */
export const PUBLISHED_EXPORTS = {
  ".": { types: "./dist/index.d.mts", default: "./dist/index.mjs" },
};

/**
 * The manifest as it goes into the tarball: exports point at dist/, and
 * the scripts (the Vite 6 postinstall) and the devDependencies (the
 * workspace packages, which the build bundles in) are gone. `private`
 * stays as the workspace has it, so a test tarball can never be
 * published. Only `publish` (`npm run release:publish`) removes it.
 */
export function publishedManifest(pkg: Manifest, opts: { publish?: boolean } = {}): Manifest {
  const out: Manifest = { ...pkg, exports: PUBLISHED_EXPORTS };
  for (const k of WORKSPACE_ONLY) delete out[k];
  if (opts.publish) delete out.private;
  return out;
}

/** What `npm run release:publish` finds before it publishes (scripts/release.mjs). */
export interface ReleaseState {
  /** The version in packages/vite/package.json. */
  version: string;
  /** The versions on npm. Empty when the package is not there yet. */
  published: string[];
  /** The files that git shows as changed and that go into the package: packages/ and the root manifest and lockfile. */
  dirty: string[];
  /** True when the git tag v<version> exists. */
  tagged: boolean;
  /** True when HEAD is not on the remote branch yet, or the branch has no remote. */
  unpushed: boolean;
}

/** The reasons not to publish now, each as a sentence that says what to do. Empty when the release can go. */
export function releaseProblems(s: ReleaseState): string[] {
  const out: string[] = [];
  if (s.version === "0.0.0" || !/^\d+\.\d+\.\d+$/.test(s.version))
    out.push(`The version "${s.version}" is not a release version. Set version in packages/vite/package.json.`);
  if (s.published.includes(s.version))
    out.push(`${s.version} is already on npm. Bump version in packages/vite/package.json and commit it.`);
  if (s.tagged) out.push(`The tag v${s.version} exists already. Bump version in packages/vite/package.json.`);
  if (s.dirty.length)
    out.push(
      `Commit these changes first, so the tag names what you publish: ${s.dirty.slice(0, 5).join(", ")}${s.dirty.length > 5 ? ` and ${s.dirty.length - 5} more` : ""}.`,
    );
  if (s.unpushed) out.push("Push your commits first, so the tag points at a commit on the remote.");
  return out;
}

/** A release version's three numbers, or null when the text is not `major.minor.patch`. */
function parts(v: string): [number, number, number] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/**
 * The version that `npm run release -- <bump>` sets (scripts/release-all.mjs).
 * The bump is `patch`, `minor`, `major` or an exact `x.y.z` above the
 * current version. Null when the bump is none of these.
 */
export function nextVersion(current: string, bump: string): string | null {
  const now = parts(current);
  if (!now) return null;
  const [major, minor, patch] = now;
  if (bump === "patch") return `${major}.${minor}.${patch + 1}`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  if (bump === "major") return `${major + 1}.0.0`;
  const exact = parts(bump);
  if (!exact) return null;
  const [a, b, c] = exact;
  const above = a !== major ? a > major : b !== minor ? b > minor : c > patch;
  return above ? bump : null;
}

/** The files that the tarball holds, from the manifest's `files`, plus the README and the license. */
export function packedFiles(pkg: Manifest): string[] {
  const files = Array.isArray(pkg.files) ? pkg.files.filter((f): f is string => typeof f === "string") : [];
  return [...files, "LICENSE", "README.md"];
}
