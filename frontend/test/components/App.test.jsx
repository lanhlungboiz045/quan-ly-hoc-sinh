import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { router } from "../../src/App.jsx";

const api = vi.hoisted(() => ({
  currentUser: vi.fn(),
  getAttendanceSession: vi.fn(),
  listResource: vi.fn(),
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

  it.each([
    ["logging out", (user) => user.click(screen.getByRole("button", { name: "Đăng xuất" }))],
    ["an expired login", () => act(() => api.setUnauthorizedHandler.mock.calls.findLast(([handler]) => handler)[0]())],
  ])("returns to the login screen after %s", async (_case, leave) => {
    const user = userEvent.setup();
    // Đăng xuất đổi thẳng window.location.hash nên React Router nhắc rằng cú này không chặn được: đúng ý muốn.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await act(() => router.navigate("/attendance?session=1"));
    render(<RouterProvider router={router} />);
    await user.click(await screen.findByRole("button", { name: "Có mặt" }));

    await leave(user);

    expect(await screen.findByRole("button", { name: "Đăng nhập" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await vi.waitFor(() => expect(router.state.location.pathname).not.toBe("/attendance"));
  });
});
