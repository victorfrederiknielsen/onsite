// Recent searches, in this browser only. Storage can be off (a private
// window), so every read and write may fail and the app works without it.

const KEY = "ledgerly-recent-searches";
/** What a first visit shows, so the list is never empty in the playground. */
const SEED = ["Okafor", "INV-2042", "portal"];

export function recentSearches(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return SEED;
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 6) : [];
  } catch {
    return SEED;
  }
}

export function addRecent(q: string): void {
  try {
    const next = [q, ...recentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // No storage: nothing to remember.
  }
}

export function clearRecent(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // No storage.
  }
}
