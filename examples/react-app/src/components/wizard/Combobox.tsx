import { useId, useState } from "react";

import { Highlight } from "../ui/Highlight";

export interface Option {
  value: string;
  label: string;
  hint?: string;
}

/**
 * A select with a search field: type to filter, arrow keys to move,
 * Enter to choose, Escape to close.
 */
export function Combobox({
  id,
  options,
  value,
  onChange,
  placeholder,
  invalid,
}: {
  id: string;
  options: Option[];
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  invalid?: boolean;
}) {
  const chosen = options.find((o) => o.value === value);
  const [text, setText] = useState(chosen?.label ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useId();
  const shown = options.filter((o) =>
    `${o.label} ${o.hint ?? ""}`
      .toLowerCase()
      .includes(text.toLowerCase() === chosen?.label.toLowerCase() ? "" : text.toLowerCase()),
  );

  const pick = (o: Option) => {
    onChange(o.value);
    setText(o.label);
    setOpen(false);
  };

  return (
    <div className="combo">
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${list}-${shown[active].value}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setText(chosen?.label ?? "");
        }}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
          if (!e.target.value) onChange("");
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, shown.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && open && shown[active]) {
            e.preventDefault();
            pick(shown[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      <span className="combo-caret" aria-hidden="true">
        ▾
      </span>
      {open && (
        <div id={list} role="listbox" className="combo-list">
          {shown.length === 0 && <div className="combo-empty">No match for “{text}”</div>}
          {shown.map((o, i) => (
            <div
              key={o.value}
              id={`${list}-${o.value}`}
              role="option"
              tabIndex={-1}
              aria-selected={o.value === value}
              className={i === active ? "active" : undefined}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span>
                <Highlight text={o.label} query={text === chosen?.label ? "" : text} />
              </span>
              {o.hint && <span className="muted small">{o.hint}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
