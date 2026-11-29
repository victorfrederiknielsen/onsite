// Renders the agent's reply as plain text with code and bold. Backtick spans
// become <code>, **bold** spans become <strong> and fenced blocks become
// <pre>. Everything goes in as text nodes: no HTML from the reply ever
// reaches the page.

/** A `code` span. */
const CODE = /(`[^`\n]+`)/;
/** A `code` span, or a **bold** span on one line that may hold code spans. */
const SPAN = /(`[^`\n]+`|\*\*(?=\S)(?:`[^`\n]+`|[^`\n])+?(?<=\S)\*\*)/;

/** Splits text into text nodes, `code` spans and, outside bold, **bold** spans. */
function inline(p: HTMLElement, text: string, bold = true) {
  text.split(bold ? SPAN : CODE).forEach((part, i) => {
    if (i % 2 === 0) {
      if (part) p.append(document.createTextNode(part));
    } else if (part.startsWith("`")) {
      const code = document.createElement("code");
      code.textContent = part.slice(1, -1);
      p.append(code);
    } else {
      const strong = document.createElement("strong");
      inline(strong, part.slice(2, -2), false);
      p.append(strong);
    }
  });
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
