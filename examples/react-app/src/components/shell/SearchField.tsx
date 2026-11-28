import { type FormEvent, useEffect, useRef } from "react";

import { go, href } from "../../router";
import { addRecent } from "../search/recent";

/** True when a key press goes to a field, also inside a shadow root (such as Onsite's panel). */
export function typingIn(e: KeyboardEvent): boolean {
  const el = e.composedPath()[0] as HTMLElement | undefined;
  if (!el || !(el instanceof HTMLElement)) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

/** The search field in the top bar. "/" or ⌘K (Ctrl+K) puts the cursor in it. */
export function SearchField() {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const k = e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey);
      const slash = e.key === "/" && !typingIn(e) && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (!k && !slash) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = input.current?.value.trim() ?? "";
    if (q) addRecent(q);
    go(href("/search", { q }));
    input.current?.blur();
  };

  return (
    <search className="search-field">
      <form onSubmit={submit}>
        <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10.5 10.5l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <input
          ref={input}
          type="search"
          name="q"
          placeholder="Search invoices, customers, projects, people"
          aria-label="Search"
          aria-keyshortcuts="/ Meta+K Control+K"
          onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()}
        />
        <kbd>/</kbd>
      </form>
    </search>
  );
}
