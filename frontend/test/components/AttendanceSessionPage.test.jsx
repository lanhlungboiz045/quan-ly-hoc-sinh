import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Link, Outlet, RouterProvider } from "react-router-dom";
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
  // useBlocker chỉ chạy trong data router. Có sẵn một trang phía trước để thử nút Back.
  const router = createMemoryRouter(
    [{
      element: <><Link to="/today">Hôm nay</Link><Outlet /></>,
      children: [
        { path: "/attendance", element: <AttendanceSessionPage /> },
        { path: "/today", element: <p>Trang Hôm nay</p> },
        { path: "/schedules", element: <p>Trang Lịch học</p> },
      ],
    }],
    { initialEntries: ["/schedules", path], initialIndex: 1 },
  );
  const view = render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={{ user: { id: 2, role: "TEACHER" }, notify }}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { ...view, router, queryClient };
}

const twoSessions = [
  { id: 1, class_id: 3, class_name: "Toán 8", starts_at: "2026-12-10T19:00:00", ends_at: "2026-12-10T20:00:00" },
  { id: 2, class_id: 3, class_name: "Toán 8", starts_at: "2026-12-12T19:00:00", ends_at: "2026-12-12T20:00:00" },
];
const discardDialog = () => screen.queryByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
const presentButton = () => screen.getByRole("button", { name: "Có mặt" });

async function markPresent(user) {
  await screen.findByText("Nguyễn An");
  await user.click(presentButton());
}

function closeTab() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event;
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

  it("asks exactly once when switching session, then opens the other session without the old marks", async () => {
    const user = userEvent.setup();
    api.listResource.mockResolvedValue(twoSessions);
    const { router } = renderPage(vi.fn());
    await markPresent(user);

    await user.click(screen.getByRole("button", { name: "Buổi sau" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(discardDialog()).toHaveTextContent("Chuyển sang buổi khác sẽ bỏ các thay đổi đó.");
    await user.click(screen.getByRole("button", { name: "Bỏ thay đổi" }));

    await waitFor(() => expect(router.state.location.search).toBe("?session=2"));
    await screen.findByText("Nguyễn An");
    expect(discardDialog()).not.toBeInTheDocument();
    expect(presentButton()).toHaveAttribute("aria-pressed", "false");
  });

  it.each([
    ["a link", (user) => user.click(screen.getByRole("link", { name: "Hôm nay" })), "Trang Hôm nay"],
    ["browser Back", (_user, router) => act(() => router.navigate(-1)), "Trang Lịch học"],
  ])("asks before unsaved marks are lost through %s", async (_case, leave, destination) => {
    const user = userEvent.setup();
    const { router } = renderPage(vi.fn());
    await markPresent(user);

    await leave(user, router);
    expect(await screen.findByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" })).toHaveTextContent("Rời trang này sẽ bỏ các thay đổi đó.");
    await user.click(screen.getByRole("button", { name: "Hủy" }));
    await waitFor(() => expect(discardDialog()).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/attendance");
    expect(presentButton()).toHaveAttribute("aria-pressed", "true");

    await leave(user, router);
    await user.click(await screen.findByRole("button", { name: "Bỏ thay đổi" }));
    expect(await screen.findByText(destination)).toBeInTheDocument();
    expect(discardDialog()).not.toBeInTheDocument();
  });

  it("asks before browser Back returns to another session", async () => {
    const user = userEvent.setup();
    api.listResource.mockResolvedValue(twoSessions);
    const { router } = renderPage(vi.fn());
    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Buổi sau" }));
    await waitFor(() => expect(router.state.location.search).toBe("?session=2"));
    await markPresent(user);

    await act(() => router.navigate(-1));
    await user.click(await screen.findByRole("button", { name: "Bỏ thay đổi" }));
    await waitFor(() => expect(router.state.location.search).toBe("?session=1"));
  });

  it("leaves without asking when nothing is unsaved", async () => {
    const user = userEvent.setup();
    renderPage(vi.fn());
    await screen.findByText("Nguyễn An");
    expect(closeTab().defaultPrevented).toBe(false);

    await user.click(screen.getByRole("link", { name: "Hôm nay" }));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
  });

  it("guards closing the tab only while marks are unsaved, and leaves freely after saving", async () => {
    const user = userEvent.setup();
    api.saveAttendanceSession.mockResolvedValue({ records: [{ enrollment_id: 11, status: "PRESENT", note: "" }] });
    renderPage(vi.fn());
    await markPresent(user);
    expect(closeTab().defaultPrevented).toBe(true);

    await user.click(screen.getByRole("button", { name: "Lưu buổi học" }));
    await screen.findByRole("button", { name: "Đã lưu" });
    expect(closeTab().defaultPrevented).toBe(false);
    await user.click(screen.getByRole("link", { name: "Hôm nay" }));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
  });

  it("continues to the chosen page when a save finishes while the question is open", async () => {
    const user = userEvent.setup();
    let finish;
    api.saveAttendanceSession.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderPage(vi.fn());
    await markPresent(user);
    await user.click(screen.getByRole("button", { name: "Lưu buổi học" }));
    await user.click(screen.getByRole("link", { name: "Hôm nay" }));
    expect(discardDialog()).toBeInTheDocument();

    await act(async () => finish({ records: [{ enrollment_id: 11, status: "PRESENT", note: "" }] }));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
  });

  it("returns to Today without asking when the session is deleted while marks are unsaved", async () => {
    const user = userEvent.setup();
    const { queryClient } = renderPage(vi.fn());
    await markPresent(user);

    api.getAttendanceSession.mockRejectedValue(Object.assign(new Error("Không tìm thấy buổi học."), { status: 404 }));
    await act(() => queryClient.invalidateQueries({ queryKey: ["attendance-session"] }));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
    expect(discardDialog()).not.toBeInTheDocument();
  });

  it("returns to Today without an error when the session is deleted while the question is open", async () => {
    const user = userEvent.setup();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { queryClient, router } = renderPage(vi.fn());
    await markPresent(user);
    await act(() => router.navigate("/schedules"));
    expect(discardDialog()).toBeInTheDocument();

    api.getAttendanceSession.mockRejectedValue(Object.assign(new Error("Không tìm thấy buổi học."), { status: 404 }));
    await act(() => queryClient.invalidateQueries({ queryKey: ["attendance-session"] }));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/today");
    expect(discardDialog()).not.toBeInTheDocument();
    expect(logged).not.toHaveBeenCalled();
  });

  it("locks the sheet before the class day and says when it opens", async () => {
    const user = userEvent.setup();
    api.getAttendanceSession.mockResolvedValue({
      schedule: { ...twoSessions[0], upcoming: true },
      roster: [{ enrollment_id: 11, student_id: 9, full_name: "Nguyễn An", contact_phone: "" }],
    });
    renderPage(vi.fn());

    expect(await screen.findByText("Chưa đến ngày học, từ ngày 10/12/2026 mới điểm danh được.")).toBeInTheDocument();
    expect(screen.getByText("Nguyễn An")).toBeInTheDocument();
    for (const name of ["Có mặt", "Vắng", "Tất cả có mặt"]) expect(screen.getByRole("button", { name })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Ghi chú cho Nguyễn An" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /lưu/i })).not.toBeInTheDocument();
    await user.keyboard("1");
    expect(presentButton()).toHaveAttribute("aria-pressed", "false");
  });

  describe("with a cancelled session", () => {
    const message = "Buổi học này đã báo nghỉ nên không điểm danh.";
    const cancelledSession = (status) => ({
      schedule: { id: 1, class_id: 3, class_name: "Toán 8", starts_at: "2026-12-10T19:00:00", cancelled: true },
      roster: [{ enrollment_id: 11, student_id: 9, full_name: "Nguyễn An", contact_phone: "", status }],
    });
    const off = "2026-12-09T08:00:00.000Z";
    const day = (id, date, cancelled_at = null) => ({ ...twoSessions[0], id, starts_at: `${date}T19:00:00`, cancelled_at });

    it("locks the sheet of a cancelled session and skips cancelled ones in the picker", async () => {
      const user = userEvent.setup();
      api.listResource.mockResolvedValue([
        day(5, "2026-12-08"), day(6, "2026-12-09", off), day(1, "2026-12-10", off), day(7, "2026-12-11", off), day(2, "2026-12-12"),
      ]);
      api.getAttendanceSession.mockResolvedValueOnce(cancelledSession());
      const { router } = renderPage(vi.fn());

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Xem trong lịch" })).toHaveAttribute("href", "/schedules?week=2026-12-07&session=1");
      for (const name of ["Có mặt", "Vắng", "Tất cả có mặt", "Xuất Excel"]) {
        expect(screen.getByRole("button", { name })).toBeDisabled();
      }
      // Chưa lưu gì nên không được ghi "Đã lưu".
      expect(screen.queryByRole("button", { name: /lưu/i })).not.toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Ghi chú cho Nguyễn An" })).toBeDisabled();
      const picker = screen.getByRole("combobox", { name: "Buổi học" });
      expect([...picker.options].map((option) => option.value)).toEqual(["5", "1", "2"]);
      expect(picker).toHaveValue("1");

      await user.click(screen.getByRole("button", { name: "Buổi sau" }));
      await waitFor(() => expect(router.state.location.search).toBe("?session=2"));
      await waitFor(() => expect(screen.queryByText(message)).not.toBeInTheDocument());
      expect([...picker.options].map((option) => option.value)).toEqual(["5", "2"]);
      await user.click(screen.getByRole("button", { name: "Buổi trước" }));
      await waitFor(() => expect(router.state.location.search).toBe("?session=5"));
    });

    it("keeps the draft and still asks when the session is cancelled while marking", async () => {
      const user = userEvent.setup();
      const notify = vi.fn();
      const refusal = "Buổi học đã báo nghỉ nên không điểm danh được.";
      api.saveAttendanceSession.mockImplementationOnce(async () => {
        api.getAttendanceSession.mockResolvedValue(cancelledSession());
        throw Object.assign(new Error(refusal), { status: 409 });
      });
      renderPage(notify);
      await markPresent(user);
      await user.type(screen.getByRole("textbox", { name: "Ghi chú cho Nguyễn An" }), "đến sớm");
      await user.click(screen.getByRole("button", { name: "Lưu buổi học" }));

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(notify).toHaveBeenCalledWith(refusal, "error");
      expect(presentButton()).toHaveAttribute("aria-pressed", "true");
      expect(presentButton()).toBeDisabled();
      expect(screen.getByRole("textbox", { name: "Ghi chú cho Nguyễn An" })).toHaveValue("đến sớm");
      expect(screen.getByText("Có thay đổi chưa lưu")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Lưu buổi học" })).toBeDisabled();

      expect(closeTab().defaultPrevented).toBe(true);
      await user.click(screen.getByRole("link", { name: "Xem trong lịch" }));
      expect(discardDialog()).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Bỏ thay đổi" }));
      expect(await screen.findByText("Trang Lịch học")).toBeInTheDocument();
    });

    it("tells the user at once when a locked sheet cannot reload offline", async () => {
      const user = userEvent.setup();
      const notify = vi.fn();
      api.getAttendanceSession.mockResolvedValue(cancelledSession());
      renderPage(notify);
      const reload = await screen.findByRole("button", { name: "Tải lại" });
      api.getAttendanceSession.mockRejectedValue(new Error("Không thể kết nối máy chủ."));
      act(() => onlineManager.setOnline(false));
      try {
        await user.click(reload);
        await waitFor(() => expect(notify).toHaveBeenCalledWith("Không thể kết nối máy chủ.", "error"));
      } finally {
        act(() => onlineManager.setOnline(true));
      }
    });

    it("reloads a locked sheet in place, keeping the draft, and unlocks it once the cancellation is undone", async () => {
      const user = userEvent.setup();
      const notify = vi.fn();
      const { queryClient } = renderPage(notify);
      await markPresent(user);
      const planned = await api.getAttendanceSession();
      api.getAttendanceSession.mockResolvedValue(cancelledSession());
      await act(() => queryClient.invalidateQueries({ queryKey: ["attendance-session"] }));
      const reload = await screen.findByRole("button", { name: "Tải lại" });

      api.getAttendanceSession.mockRejectedValueOnce(new Error("Mất kết nối"));
      await user.click(reload);
      await waitFor(() => expect(notify).toHaveBeenLastCalledWith("Mất kết nối", "error"));
      expect(screen.getByRole("alert")).toHaveTextContent("Không tải được sổ điểm danh.");
      expect(presentButton()).toBeDisabled();
      expect(presentButton()).toHaveAttribute("aria-pressed", "true");

      let finish;
      api.getAttendanceSession.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
      const calls = api.getAttendanceSession.mock.calls.length;
      await user.click(reload);
      await waitFor(() => expect(reload).toHaveTextContent("Đang tải…"));
      expect(reload).toHaveAttribute("aria-disabled", "true");
      await user.click(reload);
      expect(api.getAttendanceSession).toHaveBeenCalledTimes(calls + 1);
      await act(async () => finish(planned));

      await waitFor(() => expect(screen.queryByText(message)).not.toBeInTheDocument());
      expect(presentButton()).toBeEnabled();
      expect(presentButton()).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Lưu buổi học" })).toBeEnabled();
      // Nút Tải lại đã mất: tiêu điểm về hộp chọn buổi.
      expect(screen.getByRole("combobox", { name: "Buổi học" })).toHaveFocus();
    });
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

  it("loads the sheet once the network is back after it failed offline", async () => {
    api.getAttendanceSession.mockRejectedValueOnce(new Error("Không thể kết nối máy chủ."));
    renderPage(vi.fn());
    expect(await screen.findByText(/Không tải được sổ điểm danh/)).toBeInTheDocument();
    try {
      act(() => onlineManager.setOnline(false));
      expect(screen.getByText(/Không tải được sổ điểm danh/)).toBeInTheDocument();
    } finally {
      act(() => onlineManager.setOnline(true));
    }

    expect(await screen.findByText("Nguyễn An")).toBeInTheDocument();
    expect(screen.queryByText(/Không tải được sổ điểm danh/)).not.toBeInTheDocument();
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
