import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppShell from "../../src/components/AppShell.jsx";
import { SessionContext } from "../../src/lib/session.js";
import { ToastContext } from "../../src/lib/toastContext.js";

describe("AppShell", () => {
  it("keeps the skip link and marks the active destination", () => {
    render(
      <ToastContext.Provider value={{ toasts: [], dismiss: vi.fn() }}>
        <SessionContext.Provider value={{ user: { display_name: "Quản lý", role: "ADMIN" }, onLogout: vi.fn() }}>
          <AppShell view="students" nav={[["overview", "Tổng quan"], ["students", "Học sinh"]]} onView={vi.fn()}>
            <h1>Học sinh</h1>
          </AppShell>
        </SessionContext.Provider>
      </ToastContext.Provider>,
    );

    expect(screen.getByRole("link", { name: "Bỏ qua điều hướng" })).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("button", { name: "Học sinh" })).toHaveAttribute("aria-current", "page");
  });

  it("marks Today as the current destination while an attendance sheet is open", () => {
    render(
      <ToastContext.Provider value={{ toasts: [], dismiss: vi.fn() }}>
        <SessionContext.Provider value={{ user: { display_name: "Quản lý", role: "ADMIN" }, onLogout: vi.fn() }}>
          <AppShell view="attendance" nav={[["today", "Hôm nay"], ["students", "Học sinh"]]} onView={vi.fn()}>
            <p>Sổ điểm danh</p>
          </AppShell>
        </SessionContext.Provider>
      </ToastContext.Provider>,
    );

    expect(screen.getByRole("button", { name: "Hôm nay" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Học sinh" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("heading", { name: "Điểm danh theo buổi" })).toBeInTheDocument();
  });

  it("uses the light dashboard shell and keeps logout available", () => {
    render(
      <ToastContext.Provider value={{ toasts: [], dismiss: vi.fn() }}>
        <SessionContext.Provider value={{ user: { display_name: "Quản lý", role: "ADMIN" }, onLogout: vi.fn() }}>
          <AppShell view="overview" nav={[["overview", "Tổng quan"]]} onView={vi.fn()}>
            <p>Số liệu</p>
          </AppShell>
        </SessionContext.Provider>
      </ToastContext.Provider>,
    );

    expect(screen.getByRole("heading", { name: "Tổng quan hệ thống" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeInTheDocument();
    expect(document.querySelector(".app-frame")).toHaveClass("overview-shell");
  });

  it("shows a username instead of repeating the role in the sidebar", () => {
    render(
      <ToastContext.Provider value={{ toasts: [], dismiss: vi.fn() }}>
        <SessionContext.Provider value={{ user: { display_name: "Quản trị viên", username: "admin", role: "ADMIN" }, onLogout: vi.fn() }}>
          <AppShell view="overview" nav={[["overview", "Tổng quan"]]} onView={vi.fn()}>
            <p>Số liệu</p>
          </AppShell>
        </SessionContext.Provider>
      </ToastContext.Provider>,
    );

    expect(document.querySelector(".sidebar-foot span")).toHaveTextContent("admin");
    expect(document.querySelector(".sidebar-foot small")).toHaveTextContent("Quản trị viên");
  });

  it("switches and persists the selected theme", () => {
    localStorage.removeItem("educore-theme");
    render(
      <ToastContext.Provider value={{ toasts: [], dismiss: vi.fn() }}>
        <SessionContext.Provider value={{ user: { display_name: "Quản lý", role: "ADMIN" }, onLogout: vi.fn() }}>
          <AppShell view="overview" nav={[["overview", "Tổng quan"]]} onView={vi.fn()}>
            <p>Số liệu</p>
          </AppShell>
        </SessionContext.Provider>
      </ToastContext.Provider>,
    );

    const toggle = screen.getByRole("button", { name: /Chuyển sang giao diện/ });
    toggle.click();
    expect(document.documentElement.dataset.theme).toMatch(/light|dark/);
    expect(localStorage.getItem("educore-theme")).toMatch(/light|dark/);
  });
});
