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

/** The files that the tarball holds, from the manifest's `files`, plus the README and the license. */
export function packedFiles(pkg: Manifest): string[] {
  const files = Array.isArray(pkg.files) ? pkg.files.filter((f): f is string => typeof f === "string") : [];
  return [...files, "LICENSE", "README.md"];
}
