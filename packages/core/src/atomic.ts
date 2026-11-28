// Atomic file writes: a temporary file in the same folder, then a rename,
// so a file is either whole and old or whole and new.

import { randomBytes } from "node:crypto";
import { chmod, mkdir, open, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { TMP_MARK } from "./contracts.ts";

/** The file operations that a test can make fail, as a crash would. */
export const io = {
  rename: (from: string, to: string): Promise<void> => rename(from, to),
};

/** Sets the file at abs to content, or deletes it for null. */
export async function writeAtomic(abs: string, content: string | null): Promise<void> {
  if (content === null) {
    await rm(abs, { force: true });
    return;
  }
  const dir = path.dirname(abs);
  await mkdir(dir, { recursive: true });
  let mode = 0o644;
  try {
    mode = (await stat(abs)).mode & 0o777;
  } catch {
    // A new file.
  }
  const tmp = path.join(dir, `.${path.basename(abs)}${TMP_MARK}${randomBytes(4).toString("hex")}`);
  try {
    const fh = await open(tmp, "wx", mode);
    try {
      await fh.writeFile(content, "utf8");
      await fh.sync();
    } finally {
      await fh.close();
    }
    await chmod(tmp, mode);
    await io.rename(tmp, abs);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
}
