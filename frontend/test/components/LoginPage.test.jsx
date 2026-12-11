import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "../../src/features/auth/LoginPage.jsx";

describe("LoginPage", () => {
  beforeEach(() => localStorage.clear());

  it("shows and hides the password", async () => {
    const user = userEvent.setup();
    render(<LoginPage onLogin={vi.fn()} error="" />);

    const password = screen.getByLabelText("Mật khẩu");
    expect(password).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Hiện mật khẩu" }));
    expect(password).toHaveAttribute("type", "text");
  });

  it("remembers the username on a successful form submission", async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn().mockResolvedValue(undefined);
    render(<LoginPage onLogin={onLogin} error="" />);

    await user.type(screen.getByLabelText("Tên đăng nhập"), "lananh");
    await user.type(screen.getByLabelText("Mật khẩu"), "matkhau123");
    await user.click(screen.getByRole("checkbox", { name: "Ghi nhớ tên đăng nhập" }));
    await user.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(onLogin).toHaveBeenCalledWith({ username: "lananh", password: "matkhau123" });
    expect(localStorage.getItem("login-username")).toBe("lananh");
  });
});
