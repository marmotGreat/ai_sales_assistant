import { useId } from "react";
import { Stock, stockLabel } from "../lib/model";

export function ChoiceGroup({
  label,
  tag,
  value,
  options,
  onChange,
  columns,
}: {
  label: string;
  tag?: string;
  value: string;
  options: { value: string; label: string; note?: string }[];
  onChange: (value: string) => void;
  columns?: 2 | 3 | 4;
}) {
  const id = useId();
  return (
    <fieldset className="choice-field">
      <legend>
        {label} {tag && <span className="data-tag">{tag}</span>}
      </legend>
      <div className={"choice-list cols-" + (columns || 3)}>
        {options.map((option) => (
          <label
            className={
              "choice-option" + (value === option.value ? " selected" : "")
            }
            key={option.value}
          >
            <input
              name={id}
              type="radio"
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>
              {option.label}
              {option.note && <small>{option.note}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function StockBadge({ stock, qty }: { stock?: Stock; qty: number }) {
  const available = stock?.onHand;
  const status =
    available == null
      ? "unknown"
      : available >= qty
        ? "ok"
        : available > 0
          ? "short"
          : "out";
  return (
    <span className={"stock-badge stock-" + status}>
      {stockLabel(stock, qty)}
    </span>
  );
}
