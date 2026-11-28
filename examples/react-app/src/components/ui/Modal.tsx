import { type ReactNode, useEffect, useRef } from "react";

/**
 * A centered dialog over a dimmed page. Escape and a click on the dim
 * close it. Focus moves into it when it opens and back when it closes.
 */
export function Modal({
  title,
  onClose,
  children,
  footer,
  width = 460,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const box = useOverlayFocus(onClose);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the dim is a mouse shortcut; Escape and the Close button do the same.
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ maxWidth: width }}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

/**
 * Focuses an overlay (its first field, or the overlay itself when
 * `toField` is false), closes it on Escape, and gives focus back after.
 */
export function useOverlayFocus(onClose: () => void, toField = true) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = toField
      ? box.current?.querySelector<HTMLElement>("input, select, textarea, button:not(.icon-button)")
      : null;
    (first ?? box.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [toField]);
  return box;
}
