import { amount } from "./draft";

/** A dollar amount. It shows thousands separators when the field loses focus. */
export function CurrencyInput({
  id,
  value,
  onChange,
  invalid,
  placeholder = "0.00",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  placeholder?: string;
}) {
  return (
    <span className="money-input">
      <span aria-hidden="true">$</span>
      <input
        id={id}
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
        onBlur={() => {
          const n = amount(value);
          if (Number.isFinite(n))
            onChange(n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        }}
      />
      <span className="money-unit">USD</span>
    </span>
  );
}
