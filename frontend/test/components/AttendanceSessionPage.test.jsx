import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttendanceSessionPage from "../../src/features/attendance/AttendanceSessionPage.jsx";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  getAttendanceSession: vi.fn(),
  importClass: vi.fn(),
  listResource: vi.fn(),
  saveAttendanceSession: vi.fn(),
}));

vi.mock("../../src/api.js", () => api);

function renderPage(notify, path = "/attendance?session=1") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={{ user: { id: 2, role: "TEACHER" }, notify }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/attendance" element={<AttendanceSessionPage />} />
            <Route path="/today" element={<p>Trang Hôm nay</p>} />
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
}

describe("AttendanceSessionPage", () => {
  beforeEach(() => {
    api.listResource.mockResolvedValue([
      { id: 1, class_id: 3, class_name: "Toán 8", starts_at: "2026-12-10T19:00:00", ends_at: "2026-12-10T20:00:00" },
    ]);
    api.getAttendanceSession.mockResolvedValue({
      schedule: { id: 1, class_id: 3, class_name: "Toán 8", starts_at: "2026-12-10T19:00:00" },
      roster: [{ enrollment_id: 11, student_id: 9, full_name: "Nguyễn An", contact_phone: "" }],
    });
  });

  it("keeps the attendance draft after a rejected save and clears it after retry", async () => {
    const user = userEvent.setup();
    const notify = vi.fn();
    api.saveAttendanceSession.mockRejectedValueOnce(new Error("Mất kết nối"));
    api.saveAttendanceSession.mockResolvedValueOnce({
      records: [{ enrollment_id: 11, status: "PRESENT", note: "" }],
    });
    renderPage(notify);

    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Tất cả có mặt" }));
    expect(screen.getByRole("button", { name: "Có mặt" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Lưu buổi học" }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Mất kết nối", "error"));
    expect(screen.getByRole("button", { name: "Lưu buổi học" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Có mặt" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Lưu buổi học" }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Đã lưu điểm danh buổi học."));
    expect(screen.getByRole("button", { name: "Đã lưu" })).toBeDisabled();
  });

  it("asks for confirmation with ConfirmDialog before discarding unsaved attendance changes", async () => {
    const user = userEvent.setup();
    api.listResource.mockResolvedValue([
      { id: 1, class_id: 3, class_name: "Toán 8", starts_at: "2026-12-10T19:00:00", ends_at: "2026-12-10T20:00:00" },
      { id: 2, class_id: 3, class_name: "Toán 8", starts_at: "2026-12-12T19:00:00", ends_at: "2026-12-12T20:00:00" },
    ]);
    renderPage(vi.fn());

    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Có mặt" }));
    await user.click(screen.getByRole("button", { name: "Buổi sau" }));

    expect(screen.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Có mặt" })).toHaveAttribute("aria-pressed", "true");
  });

  it("returns to Today when no session is given", async () => {
    renderPage(vi.fn(), "/attendance");

    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
    expect(api.getAttendanceSession).not.toHaveBeenCalled();
  });

  it("returns to Today when the session no longer exists", async () => {
    const notify = vi.fn();
    // Danh sách lịch lưu tạm vẫn còn buổi 1: chỉ 404 của chính buổi học mới quyết định.
    api.getAttendanceSession.mockRejectedValue(
      Object.assign(new Error("Không tìm thấy buổi học."), { status: 404 }),
    );
    renderPage(notify);

    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
    expect(notify).toHaveBeenCalledWith("Không tìm thấy buổi học.", "error");
  });

  it("stays on the attendance screen when the session fails to load for another reason", async () => {
    api.getAttendanceSession.mockRejectedValue(Object.assign(new Error("Lỗi máy chủ"), { status: 500 }));
    renderPage(vi.fn());

    expect(await screen.findByText(/Không tải được sổ điểm danh/)).toBeInTheDocument();
    expect(screen.queryByText("Trang Hôm nay")).not.toBeInTheDocument();
  });

  it.each([
    ["has other sessions", [{ id: 5, class_id: 4, class_name: "Văn 9", starts_at: "2026-12-11T19:00:00" }]],
    ["is empty", []],
  ])("opens a session that is missing from the cached schedule list when the list %s", async (_case, rows) => {
    api.listResource.mockImplementation(async () => [...rows]);
    renderPage(vi.fn());

    expect(await screen.findByText("Nguyễn An")).toBeInTheDocument();
    await waitFor(() => expect(api.listResource).toHaveBeenCalledTimes(2));
    // Chờ thêm để chắc rằng danh sách vẫn thiếu buổi 1 không gây tải lại mãi.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.listResource).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Nguyễn An")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Buổi học" })).toHaveValue("1");
  });

  it("types digits into the note without changing the attendance status", async () => {
    const user = userEvent.setup();
    renderPage(vi.fn());

    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Có mặt" }));
    const note = screen.getByRole("textbox", { name: "Ghi chú cho Nguyễn An" });
    await user.type(note, "trễ 10 phút, gọi 0912 234");

    expect(note).toHaveValue("trễ 10 phút, gọi 0912 234");
    expect(screen.getByRole("button", { name: "Có mặt" })).toHaveAttribute("aria-pressed", "true");
  });

  it("applies number shortcuts on a status button but ignores modifier combinations", async () => {
    const user = userEvent.setup();
    renderPage(vi.fn());

    await screen.findByText("Nguyễn An");
    const present = screen.getByRole("button", { name: "Có mặt" });
    const [, second] = screen.getByRole("group", { name: "Chuyên cần của Nguyễn An" }).querySelectorAll("button");
    await user.click(present);
    await user.keyboard("{Control>}2{/Control}{Alt>}2{/Alt}{Meta>}2{/Meta}");
    expect(present).toHaveAttribute("aria-pressed", "true");

    await user.keyboard("2");
    expect(second).toHaveAttribute("aria-pressed", "true");
  });
});
