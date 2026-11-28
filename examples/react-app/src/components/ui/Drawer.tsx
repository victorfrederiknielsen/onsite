import type { ReactNode } from "react";

import { useOverlayFocus } from "./Modal";

/** A panel that slides in from the right, over the page. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useOverlayFocus(onClose, false);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the dim is a mouse shortcut; Escape and the Close button do the same.
    <div className="scrim scrim-drawer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside ref={box} className="drawer" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <button type="button" className="icon-button drawer-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
        {children}
      </aside>
    </div>
  );
}
