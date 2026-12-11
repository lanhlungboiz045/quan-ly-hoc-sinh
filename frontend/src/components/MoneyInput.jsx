import { useEffect, useRef, useState } from "react";
import { formatVndInput, parseVndInput } from "./moneyInput.js";

export { digitsOnly, formatVndInput, parseVndInput } from "./moneyInput.js";

export default function MoneyInput({
  value,
  onChange,
  min = 0,
  max,
  required = false,
  id,
  ariaDescribedby,
  className,
}) {
  const numericValue = parseVndInput(value);
  const [displayValue, setDisplayValue] = useState(() => formatVndInput(value));
  const valueRef = useRef(numericValue);

  useEffect(() => {
    if (numericValue !== valueRef.current) {
      valueRef.current = numericValue;
      setDisplayValue(formatVndInput(numericValue));
    }
  }, [numericValue]);

  return (
    <input
      id={id}
      className={className}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      required={required}
      min={min}
      max={max}
      value={displayValue}
      aria-describedby={ariaDescribedby}
      aria-invalid={numericValue < min || (max !== undefined && numericValue > max)}
      onChange={(event) => {
        const formatted = formatVndInput(event.target.value);
        const amount = parseVndInput(event.target.value);
        valueRef.current = amount;
        setDisplayValue(formatted);
        onChange(amount);
      }}
    />
  );
}
