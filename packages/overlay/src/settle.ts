// The wait before a look: the app settles first. A page that just loaded
// or reloaded can still show loading skeletons, so a look waits until the
// app's DOM stops changing for a short time, or until a longer limit
// ends. Then it draws whatever is there.

/** The app counts as settled after this long with no change in its DOM, in milliseconds. */
export const SETTLE_QUIET_MS = 400;
/** The longest a look waits for the app to settle, in milliseconds. */
export const SETTLE_MAX_MS = 3000;

export interface SettleOptions {
  /** The quiet time. Default SETTLE_QUIET_MS. */
  quietMs?: number;
  /** The longest wait. Default SETTLE_MAX_MS. */
  maxMs?: number;
  /** The document to watch. Default: this page's document. */
  doc?: Document;
}

/**
 * Waits until the app's DOM settles: no change for `quietMs`, outside
 * Onsite's own host, which a change of the overlay never counts. It ends
 * after `maxMs` at most. It resolves true when the app settled, false when
 * the limit ended the wait. It only watches: it changes nothing.
 */
export function settle(host: Node | null, opts: SettleOptions = {}): Promise<boolean> {
  const quietMs = opts.quietMs ?? SETTLE_QUIET_MS;
  const maxMs = opts.maxMs ?? SETTLE_MAX_MS;
  const doc = opts.doc ?? document;
  return new Promise((resolve) => {
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const end = (settled: boolean) => {
      observer.disconnect();
      clearTimeout(quiet);
      clearTimeout(limit);
      resolve(settled);
    };
    const wait = () => {
      clearTimeout(quiet);
      quiet = setTimeout(() => end(true), quietMs);
    };
    const observer = new MutationObserver((records) => {
      if (records.some((r) => !host || (r.target !== host && !host.contains(r.target)))) wait();
    });
    observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    const limit = setTimeout(() => end(false), maxMs);
    wait();
  });
}
