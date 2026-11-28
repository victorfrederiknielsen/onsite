// Cuts text to a number of UTF-8 bytes without breaking a character.

const enc = new TextEncoder();
const dec = new TextDecoder();

/** The size of a string in UTF-8 bytes. */
export function byteLength(s: string): number {
  return enc.encode(s).length;
}

/** Cuts s to at most cap UTF-8 bytes. Returns the text and whether it was cut. */
export function cutBytes(s: string, cap: number): { text: string; cut: boolean } {
  const bytes = enc.encode(s);
  if (bytes.length <= cap) return { text: s, cut: false };
  let end = cap;
  // Step back over continuation bytes, so no character is split.
  while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) end--;
  return { text: dec.decode(bytes.subarray(0, end)), cut: true };
}
