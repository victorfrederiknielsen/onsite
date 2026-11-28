import type { ReactNode } from "react";

/** Text with each word of the query in a <mark>. Case does not matter. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const words = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return <>{text}</>;
  // split() with one capture group puts the matches at the odd places.
  const out: ReactNode[] = [];
  let at = 0;
  text.split(new RegExp(`(${words.join("|")})`, "gi")).forEach((part, i) => {
    out.push(i % 2 ? <mark key={at}>{part}</mark> : part);
    at += part.length;
  });
  return <>{out}</>;
}
