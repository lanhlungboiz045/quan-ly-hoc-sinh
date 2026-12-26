import { act, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import AppShell from "../../src/components/AppShell.jsx";
import { SessionContext } from "../../src/lib/session.js";
import { ToastContext } from "../../src/lib/toastContext.js";
import useToastQueue from "../../src/lib/useToasts.js";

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

  it.each([["today", 0], ["schedules", 1]])("on %s shows the browser date %i times", (view, count) => {
    render(
      <ToastContext.Provider value={{ toasts: [], dismiss: vi.fn() }}>
        <SessionContext.Provider value={{ user: { display_name: "Quản lý", role: "ADMIN" }, onLogout: vi.fn() }}>
          <AppShell view={view} nav={[["today", "Hôm nay"]]} onView={vi.fn()}><p>Nội dung</p></AppShell>
        </SessionContext.Provider>
      </ToastContext.Provider>,
    );

    expect(document.querySelectorAll(".topbar time")).toHaveLength(count);
  });

  it("moves focus to the content from the skip link without changing the route hash", async () => {
    render(
      <ToastContext.Provider value={{ toasts: [], dismiss: vi.fn() }}>
        <SessionContext.Provider value={{ user: { display_name: "Quản lý", role: "ADMIN" }, onLogout: vi.fn() }}>
          <AppShell view="attendance" nav={[["today", "Hôm nay"]]} onView={vi.fn()}><p>Sổ điểm danh</p></AppShell>
        </SessionContext.Provider>
      </ToastContext.Provider>,
    );

    await userEvent.click(screen.getByRole("link", { name: "Bỏ qua điều hướng" }));
    expect(screen.getByRole("main")).toHaveFocus();
    expect(window.location.hash).toBe("");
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

  it("runs a toast action once and closes the toast", async () => {
    const onClick = vi.fn();
    const dismiss = vi.fn();
    const toasts = [
      { id: 7, text: "Đã báo phụ huynh.", kind: "success", action: { label: "Hoàn tác", onClick } },
      { id: 8, text: "Đã lưu.", kind: "success" },
    ];
    render(
      <ToastContext.Provider value={{ toasts, dismiss }}>
        <SessionContext.Provider value={{ user: { display_name: "Quản lý", role: "ADMIN" }, onLogout: vi.fn() }}>
          <AppShell view="today" nav={[["today", "Hôm nay"]]} onView={vi.fn()}>
            <p>Buổi học</p>
          </AppShell>
        </SessionContext.Provider>
      </ToastContext.Provider>,
    );

    const [withAction, plain] = screen.getAllByRole("status");
    expect(within(plain).getAllByRole("button")).toEqual([within(plain).getByRole("button", { name: "Đóng thông báo" })]);

    // dismiss là giả nên toast còn nguyên: cú bấm đúp không được chạy hành động lần hai.
    await userEvent.dblClick(within(withAction).getByRole("button", { name: "Hoàn tác" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledWith(7);
  });

  it("keeps a toast with an action for 8 seconds and an ordinary one for 4", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useToastQueue());
      const texts = () => result.current.toasts.map((toast) => toast.text);

      act(() => {
        result.current.notify("Thường");
        result.current.notify("Có nút", "success", { label: "Hoàn tác", onClick: vi.fn() });
      });
      act(() => vi.advanceTimersByTime(3999));
      expect(texts()).toEqual(["Thường", "Có nút"]);
      act(() => vi.advanceTimersByTime(1));
      expect(texts()).toEqual(["Có nút"]);
      act(() => vi.advanceTimersByTime(3999));
      expect(texts()).toEqual(["Có nút"]);
      act(() => vi.advanceTimersByTime(1));
      expect(texts()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
