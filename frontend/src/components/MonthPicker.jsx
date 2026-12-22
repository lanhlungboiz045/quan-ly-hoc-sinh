import { useRef } from "react";
import { shiftMonth } from "../lib/clock.js";

function formatMonthLabel(period) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(period || ""));
  return match ? `Tháng ${match[2]}/${match[1]}` : String(period || "");
}

export default function MonthPicker({
  value,
  onChange,
  label = formatMonthLabel(value),
  inputLabel = "Chọn tháng",
  groupLabel = "Điều hướng tháng",
}) {
  const inputRef = useRef(null);

  function openPicker() {
    const input = inputRef.current;
    if (typeof input?.showPicker === "function") input.showPicker();
    else {
      input?.focus();
      input?.click();
    }
  }

  return (
    <div className="overview-month" role="group" aria-label={groupLabel}>
      <button type="button" className="month-step" aria-label="Tháng trước" onClick={() => onChange(shiftMonth(value, -1))}>
        <svg className="month-step-icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3.5 5.5 8l4.5 4.5" />
        </svg>
      </button>
      <span className="month-divider" aria-hidden="true" />
      <button type="button" className="month-picker" onClick={openPicker}>
        <svg className="month-calendar-icon" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2" y="3.2" width="12" height="10.8" rx="2" />
          <path d="M5.2 1.8v2.6M10.8 1.8v2.6M2 6.8h12" />
        </svg>
        <strong>{label}</strong>
        <svg className="month-caret-icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4.5 6.5 8 10l3.5-3.5" />
        </svg>
        <input
          ref={inputRef}
          type="month"
          value={value}
          aria-label={inputLabel}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => onChange(event.target.value)}
        />
      </button>
      <span className="month-divider" aria-hidden="true" />
      <button type="button" className="month-step" aria-label="Tháng tiếp theo" onClick={() => onChange(shiftMonth(value, 1))}>
        <svg className="month-step-icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M6 3.5 10.5 8 6 12.5" />
        </svg>
      </button>
    </div>
  );
}
