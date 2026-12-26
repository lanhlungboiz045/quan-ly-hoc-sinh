import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { router } from "../../src/App.jsx";

const api = vi.hoisted(() => ({
  currentUser: vi.fn(),
  getAttendanceSession: vi.fn(),
  getClass: vi.fn(),
  listResource: vi.fn(),
  listRoster: vi.fn(),
  logout: vi.fn(),
  setUnauthorizedHandler: vi.fn(),
}));

vi.mock("../../src/api.js", async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const schedule = { id: 1, class_id: 3, class_name: "Toán 8", starts_at: "2026-12-10T19:00:00", ends_at: "2026-12-10T20:00:00" };

describe("App with an unsaved attendance sheet", () => {
  beforeEach(() => {
    api.currentUser.mockResolvedValue({ user: { id: 1, role: "ADMIN", username: "admin" } });
    api.listResource.mockResolvedValue([schedule]);
    api.getAttendanceSession.mockResolvedValue({
      schedule,
      roster: [{ enrollment_id: 11, student_id: 9, full_name: "Nguyễn An", contact_phone: "" }],
    });
    api.logout.mockResolvedValue(undefined);
  });

  async function openUnsavedSheet() {
    const user = userEvent.setup();
    await act(() => router.navigate("/attendance?session=1"));
    render(<RouterProvider router={router} />);
    await user.click(await screen.findByRole("button", { name: "Có mặt" }));
    return user;
  }

  it("returns to the login screen after logging out once the question is accepted", async () => {
    const user = await openUnsavedSheet();
    await user.click(screen.getByRole("button", { name: "Đăng xuất" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Bỏ thay đổi" }));

    expect(await screen.findByRole("button", { name: "Đăng nhập" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await vi.waitFor(() => expect(router.state.location.pathname).not.toBe("/attendance"));
  });

  it("returns to the login screen after an expired login without leaving the sheet", async () => {
    await openUnsavedSheet();
    act(() => api.setUnauthorizedHandler.mock.calls.findLast(([handler]) => handler)[0]());

    expect(await screen.findByRole("button", { name: "Đăng nhập" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/attendance");
  });
});

describe("App class pages", () => {
  it.each(["ADMIN", "TEACHER"])("sends an old scores link to the class list for %s, without trapping Back", async (role) => {
    api.currentUser.mockResolvedValue({ user: { id: 2, role, username: "lan" } });
    api.listResource.mockResolvedValue([]);
    await act(() => router.navigate("/schedules"));
    await act(() => router.navigate("/grades"));
    render(<RouterProvider router={router} />);

    expect(await screen.findByText("0 lớp học")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/classes");
    expect(screen.getByRole("button", { name: "Lớp học" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("button", { name: "Điểm" })).not.toBeInTheDocument();

    await act(() => router.navigate(-1));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/schedules"));
  });

  it.each(["/classes/8", "/classes/8/khong-co", "/classes/8/khong-co/sau"])("opens the student tab for a teacher at %s", async (path) => {
    api.currentUser.mockResolvedValue({ user: { id: 2, role: "TEACHER", username: "lan" } });
    api.getClass.mockResolvedValue({ id: 8, name: "Toán 8", grade_level: 8, is_active: true, student_count: 0, teachers: [], next_session: null, attendance_session_id: null });
    api.listRoster.mockResolvedValue([]);
    await act(() => router.navigate(path));
    render(<RouterProvider router={router} />);

    expect(await screen.findByText("Lớp chưa có học sinh đang học.")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/classes/8");
    expect(screen.getByRole("link", { name: "Học sinh" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Lớp học" })).toHaveAttribute("aria-current", "page");
  });
});
