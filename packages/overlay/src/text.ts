// Renders the agent's reply as plain text with code. Backtick spans become
// <code> and fenced blocks become <pre>. Everything goes in as text nodes:
// no HTML from the reply ever reaches the page.

/** Splits one paragraph into text and `code` spans. */
function inline(p: HTMLElement, text: string) {
  const parts = text.split(/(`[^`\n]+`)/);
  for (const part of parts) {
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      const code = document.createElement("code");
      code.textContent = part.slice(1, -1);
      p.append(code);
    } else if (part) p.append(document.createTextNode(part));
  }
}

/** The reply as paragraphs, inline code and code blocks. */
export function renderReply(text: string): DocumentFragment {
  const out = document.createDocumentFragment();
  // Fenced blocks first: ``` with an optional language, up to the next ```.
  const chunks = text.split(/```[^\n`]*\n?([\s\S]*?)(?:```|$)/);
  chunks.forEach((chunk, i) => {
    if (i % 2 === 1) {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = chunk.replace(/\n$/, "");
      pre.append(code);
      out.append(pre);
      return;
    }
    for (const para of chunk.split(/\n{2,}/)) {
      if (!para.trim()) continue;
      const p = document.createElement("p");
      inline(p, para.replace(/^\n+|\n+$/g, ""));
      out.append(p);
    }
  });
  return out;
}
