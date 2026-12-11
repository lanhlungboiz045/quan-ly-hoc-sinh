import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import MoneyInput from "../../src/components/MoneyInput.jsx";

function ControlledMoneyInput({ onChange }) {
  const [value, setValue] = useState(0);
  return (
    <label>
      Số tiền
      <MoneyInput value={value} onChange={(amount) => { setValue(amount); onChange(amount); }} />
    </label>
  );
}

describe("MoneyInput", () => {
  it("formats digits while typing and reports a safe integer", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledMoneyInput onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "Số tiền" });

    await user.clear(input);
    await user.type(input, "500000");

    expect(input).toHaveValue("500.000");
    expect(onChange).toHaveBeenLastCalledWith(500000);
    expect(input).toHaveAttribute("inputmode", "numeric");
  });
});
