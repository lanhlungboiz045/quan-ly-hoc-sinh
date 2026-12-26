import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SessionList from "../../src/features/today/SessionList.jsx";
import TodayPage from "../../src/features/today/TodayPage.jsx";
import { createQueryClient, keys } from "../../src/lib/queries.js";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  getTodayOverview: vi.fn(),
  markAbsenceNotified: vi.fn(),
  undoAbsenceNotified: vi.fn(),
}));

vi.mock("../../src/api.js", () => api);

const session = {
  id: 1,
  class_id: 3,
  class_name: "Toán 9A",
  starts_at: "2026-12-26T17:30:00",
  ends_at: "2026-12-26T19:00:00",
  location: "Phòng 2",
  student_count: 12,
  marked_count: 0,
};

const emptyDay = { date: "2026-12-26", sessions: [], next_session: null, unfinished: [] };
const absence = {
  id: 41,
  full_name: "Nguyễn An",
  parent_name: "Nguyễn Hà",
  contact_phone: "0901234567",
  class_name: "Toán 9A",
  starts_at: "2026-12-26T17:30:00",
};
const secondAbsence = { ...absence, id: 42, full_name: "Trần Bình", parent_name: null, contact_phone: null };
const adminDay = {
  ...emptyDay,
  sessions: [session],
  absences: [absence, secondAbsence],
  tuition: { month: "2026-12", students_owing: 0, classes_without_invoices: 0 },
};

function deferred() {
  const result = {};
  result.promise = new Promise((resolve, reject) => Object.assign(result, { resolve, reject }));
  return result;
}

function renderPage({ role = "ADMIN", notify = vi.fn() } = {}) {
  const queryClient = createQueryClient();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={{ user: { id: 1, role }, notify }}>
        <MemoryRouter>
          <TodayPage />
        </MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { ...view, notify, queryClient };
}

// TanStack Query báo cho giao diện ở lượt setTimeout sau: chờ xong mới khẳng định "không hiện lại".
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
const reportButton = (name) => screen.queryByRole("button", { name: `Đã báo phụ huynh của ${name}` });
const findReportButton = (name) => screen.findByRole("button", { name: `Đã báo phụ huynh của ${name}` });

describe("TodayPage", () => {
  beforeEach(() => {
    api.getTodayOverview.mockReset().mockResolvedValue({ ...emptyDay, sessions: [session] });
    api.markAbsenceNotified.mockReset().mockResolvedValue({ id: 41, notified_at: "2026-12-26T11:00:00.000Z" });
    api.undoAbsenceNotified.mockReset().mockResolvedValue({ id: 41, notified_at: null });
  });
  afterEach(() => onlineManager.setOnline(true));

  it("links each session to its attendance sheet", async () => {
    renderPage();

    expect(await screen.findByRole("link", { name: "Điểm danh Toán 9A lúc 17:30" })).toHaveAttribute(
      "href",
      "/attendance?session=1",
    );
    expect(screen.getByRole("heading", { level: 2, name: "Buổi học" })).toBeInTheDocument();
  });

  it("shows the server's date and follows it to the next day when the page regains focus", async () => {
    renderPage();
    expect(await screen.findByText("Thứ Bảy, 26/12/2026")).toHaveAttribute("datetime", "2026-12-26");
    expect(screen.getByRole("heading", { level: 2, name: "Buổi học" })).toHaveTextContent(/^Buổi học$/);

    api.getTodayOverview.mockResolvedValue({ ...emptyDay, date: "2026-12-27" });
    act(() => void window.dispatchEvent(new Event("visibilitychange")));

    expect(await screen.findByText("Chủ Nhật, 27/12/2026")).toBeInTheDocument();
    expect(screen.queryByText("Thứ Bảy, 26/12/2026")).not.toBeInTheDocument();
    expect(api.getTodayOverview).toHaveBeenCalledTimes(2);
  });

  it("shows a loading state until the sessions arrive", () => {
    api.getTodayOverview.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByLabelText("Đang tải dữ liệu")).toHaveAttribute("aria-busy", "true");
  });

  it("marks an absence as reported and can undo it", async () => {
    const user = userEvent.setup();
    let reported = false;
    api.getTodayOverview.mockImplementation(async () => ({
      ...adminDay,
      absences: reported ? [secondAbsence] : [absence, secondAbsence],
    }));
    api.markAbsenceNotified.mockImplementation(async () => { reported = true; });
    api.undoAbsenceNotified.mockImplementation(async () => { reported = false; });
    const { notify } = renderPage();

    const button = await findReportButton("Nguyễn An");
    expect(button).toHaveTextContent(/^Đã báo$/);
    await user.click(button);

    await waitFor(() => expect(notify).toHaveBeenCalledWith(
      "Đã báo phụ huynh của Nguyễn An.",
      "success",
      { label: "Hoàn tác", onClick: expect.any(Function) },
    ));
    expect(api.markAbsenceNotified).toHaveBeenCalledWith(41);
    expect(reportButton("Nguyễn An")).not.toBeInTheDocument();
    expect(reportButton("Trần Bình")).toBeInTheDocument();

    act(() => notify.mock.calls[0][2].onClick());
    expect(await findReportButton("Nguyễn An")).toBeInTheDocument();
    expect(api.undoAbsenceNotified).toHaveBeenCalledWith(41);
  });

  it("puts the student back when reporting fails", async () => {
    const user = userEvent.setup();
    const request = deferred();
    api.getTodayOverview.mockResolvedValue(adminDay);
    api.markAbsenceNotified.mockReturnValue(request.promise);
    const { notify } = renderPage();

    await user.click(await findReportButton("Nguyễn An"));
    await waitFor(() => expect(reportButton("Nguyễn An")).not.toBeInTheDocument());
    await act(async () => request.reject(new Error("Mất kết nối")));

    expect(await findReportButton("Nguyễn An")).toBeInTheDocument();
    expect(notify).toHaveBeenCalledExactlyOnceWith("Mất kết nối", "error");
  });

  it("fails at once instead of waiting for the network when offline", async () => {
    const user = userEvent.setup();
    api.getTodayOverview.mockResolvedValue(adminDay);
    api.markAbsenceNotified.mockRejectedValue(new Error("Mất kết nối"));
    const { notify } = renderPage();
    const button = await findReportButton("Nguyễn An");

    act(() => onlineManager.setOnline(false));
    await user.click(button);

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Mất kết nối", "error"));
    expect(await findReportButton("Nguyễn An")).toBeInTheDocument();
    act(() => onlineManager.setOnline(true));
    await settle();
  });

  it("brings back only the student whose report failed", async () => {
    const user = userEvent.setup();
    const first = deferred();
    const second = deferred();
    api.getTodayOverview.mockResolvedValue(adminDay);
    api.markAbsenceNotified.mockImplementation((id) => (id === 41 ? first.promise : second.promise));
    renderPage();

    await user.click(await findReportButton("Nguyễn An"));
    await user.click(reportButton("Trần Bình"));
    expect(await screen.findByText("Không có em nào cần báo.")).toBeInTheDocument();

    api.getTodayOverview.mockResolvedValue({ ...adminDay, absences: [absence] });
    await act(async () => second.resolve());
    await act(async () => first.reject(new Error("Mất kết nối")));

    expect(await findReportButton("Nguyễn An")).toBeInTheDocument();
    await settle();
    expect(reportButton("Trần Bình")).not.toBeInTheDocument();
  });

  it("does not bring a marked student back when older data arrives", async () => {
    const user = userEvent.setup();
    const request = deferred();
    const staleLoad = deferred();
    api.getTodayOverview.mockResolvedValue(adminDay);
    api.markAbsenceNotified.mockReturnValue(request.promise);
    const { notify, queryClient } = renderPage();
    await user.click(await findReportButton("Nguyễn An"));

    // Lượt tải nền xong trong lúc máy chủ chưa ghi: dữ liệu vẫn còn em đó.
    await act(() => queryClient.refetchQueries({ queryKey: keys.today }));
    await settle();
    expect(reportButton("Nguyễn An")).not.toBeInTheDocument();

    // Lượt tải bắt đầu trước khi ghi nhưng về sau khi ghi xong.
    api.getTodayOverview.mockReturnValueOnce(staleLoad.promise);
    act(() => void queryClient.refetchQueries({ queryKey: keys.today }));
    api.getTodayOverview.mockReturnValue(new Promise(() => {}));
    await act(async () => request.resolve());
    await waitFor(() => expect(notify).toHaveBeenCalled());
    await act(async () => staleLoad.resolve(adminDay));
    await settle();
    expect(reportButton("Nguyễn An")).not.toBeInTheDocument();
    expect(reportButton("Trần Bình")).toBeInTheDocument();
  });

  it("can undo after leaving the page", async () => {
    const user = userEvent.setup();
    api.getTodayOverview.mockResolvedValue(adminDay);
    const { notify, queryClient, rerender } = renderPage();
    await user.click(await findReportButton("Nguyễn An"));
    await waitFor(() => expect(notify).toHaveBeenCalled());
    const { onClick } = notify.mock.calls[0][2];
    rerender(null);

    api.undoAbsenceNotified.mockRejectedValueOnce(new Error("Mất kết nối"));
    onClick();
    await waitFor(() => expect(notify).toHaveBeenLastCalledWith("Mất kết nối", "error"));

    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    onClick();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: keys.today })));
  });

  it("moves focus to the next student, then to the heading", async () => {
    const user = userEvent.setup();
    api.getTodayOverview.mockResolvedValue(adminDay);
    api.markAbsenceNotified.mockReturnValue(new Promise(() => {}));
    renderPage();

    (await findReportButton("Nguyễn An")).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(reportButton("Nguyễn An")).not.toBeInTheDocument());
    expect(reportButton("Trần Bình")).toHaveFocus();

    await user.keyboard("{Enter}");
    await waitFor(() => expect(reportButton("Trần Bình")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Vắng cần báo phụ huynh" })).toHaveFocus();
  });

  it("moves focus to the previous student after the last one is marked", async () => {
    const user = userEvent.setup();
    api.getTodayOverview.mockResolvedValue(adminDay);
    api.markAbsenceNotified.mockReturnValue(new Promise(() => {}));
    renderPage();

    await user.click(await findReportButton("Trần Bình"));
    await waitFor(() => expect(reportButton("Trần Bình")).not.toBeInTheDocument());
    expect(reportButton("Nguyễn An")).toHaveFocus();
  });

  it("counts absences and tells two of the same student apart", async () => {
    api.getTodayOverview.mockResolvedValue({
      ...adminDay,
      absences: [absence, { ...absence, id: 43, class_name: "Lý 9", starts_at: "2026-12-25T19:30:00" }],
    });
    renderPage();

    expect(await screen.findByText("2 lượt vắng")).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("button", { name: "Đã báo phụ huynh của Nguyễn An" });
    expect(first).toHaveAccessibleDescription("Toán 9A · 26/12 17:30");
    expect(second).toHaveAccessibleDescription("Lý 9 · 25/12 19:30");
  });

  it("ignores the second click of a double click and a held Enter key", async () => {
    api.getTodayOverview.mockResolvedValue(adminDay);
    renderPage();
    const button = await findReportButton("Trần Bình");

    fireEvent.click(button, { detail: 2 });
    expect(fireEvent.keyDown(button, { key: "Enter", repeat: true })).toBe(false);
    expect(api.markAbsenceNotified).not.toHaveBeenCalled();
  });

  it("shows contact details and says when a number is missing", async () => {
    api.getTodayOverview.mockResolvedValue(adminDay);
    renderPage();

    const [first, second] = within(await screen.findByRole("list", { name: "Vắng cần báo phụ huynh" })).getAllByRole("listitem");
    expect(first).toHaveTextContent("Toán 9A · 26/12 17:30");
    expect(within(first).getByText("PH: Nguyễn Hà")).toBeInTheDocument();
    expect(within(first).getByText("0901234567")).toBeInTheDocument();
    expect(within(second).getByText("Chưa có số")).toBeInTheDocument();
    expect(second).not.toHaveTextContent("PH:");
  });

  it("says when nobody needs to be reported", async () => {
    api.getTodayOverview.mockResolvedValue({ ...adminDay, absences: [] });
    renderPage();

    expect(await screen.findByText("Không có em nào cần báo.")).toBeInTheDocument();
  });

  it("hides absences and tuition from teachers", async () => {
    renderPage({ role: "TEACHER" });
    await screen.findByRole("list", { name: "Buổi học" });

    expect(screen.queryByRole("heading", { name: "Vắng cần báo phụ huynh" })).not.toBeInTheDocument();
    expect(screen.queryByText(/học phí/i)).not.toBeInTheDocument();
  });

  it("shows unfinished sessions with their date", async () => {
    const heading = { level: 2, name: "Buổi trước chưa điểm danh xong" };
    api.getTodayOverview.mockResolvedValue({
      ...emptyDay,
      sessions: [session],
      unfinished: [{
        ...session, id: 9, starts_at: "2026-12-24T17:30:00", ends_at: "2026-12-24T19:00:00", student_count: 18, marked_count: 12,
      }],
    });
    const { unmount } = renderPage();

    expect(await screen.findByRole("heading", heading)).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Buổi trước chưa điểm danh xong" });
    expect(list).toHaveTextContent("12/18 em");
    expect(list).toHaveTextContent("24/12");
    unmount();

    api.getTodayOverview.mockResolvedValue({ ...emptyDay, sessions: [session] });
    renderPage();
    await screen.findByRole("list", { name: "Buổi học" });
    expect(screen.queryByRole("heading", heading)).not.toBeInTheDocument();
  });

  describe("explains an empty day", () => {
    it("with the next session", async () => {
      api.getTodayOverview.mockResolvedValue({
        ...emptyDay,
        next_session: { ...session, starts_at: "2026-12-28T17:30:00", ends_at: "2026-12-28T19:00:00" },
      });
      renderPage();

      expect(await screen.findByText("Hôm nay không có buổi học.")).toBeInTheDocument();
      const link = screen.getByRole("link", { name: "Xem buổi Toán 9A lúc 17:30 ngày 28/12" });
      expect(link).toHaveTextContent(/^Xem buổi$/);
      expect(link).toHaveAttribute("href", "/attendance?session=1");
      expect(link).not.toHaveClass("is-primary");
      expect(screen.queryByRole("heading", { name: /Hôm nay/ })).not.toBeInTheDocument();
    });

    it.each(["ADMIN", "TEACHER"])("to %s with only unfinished sessions", async (role) => {
      api.getTodayOverview.mockResolvedValue({ ...emptyDay, unfinished: [{ ...session, starts_at: "2026-12-24T17:30:00" }] });
      renderPage({ role });

      expect(await screen.findByText("Hôm nay không có buổi học.")).toBeInTheDocument();
      expect(screen.queryByText(/chưa có buổi học nào/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Buổi kế tiếp" })).not.toBeInTheDocument();
    });

    it("to a teacher without any session", async () => {
      api.getTodayOverview.mockResolvedValue(emptyDay);
      renderPage({ role: "TEACHER" });

      expect(await screen.findByText(
        "Bạn chưa có buổi học nào. Liên hệ quản lý để được phân công lớp hoặc xếp lịch.",
      )).toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    });

    it("to an admin without any session", async () => {
      api.getTodayOverview.mockResolvedValue({ ...adminDay, sessions: [] });
      renderPage();

      expect(await screen.findByText("Chưa có buổi học nào được xếp.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Mở Lịch học" })).toHaveAttribute("href", "/schedules");
    });
  });

  it("summarises tuition", async () => {
    api.getTodayOverview.mockResolvedValue({
      ...adminDay,
      tuition: { month: "2026-11", students_owing: 5, classes_without_invoices: 2 },
    });
    const { unmount } = renderPage();

    expect(await screen.findByRole("link", { name: "5 em còn nợ" })).toHaveAttribute("href", "/payments?month=2026-11&status=OUTSTANDING");
    expect(screen.getByRole("link", { name: "2 lớp chưa tạo học phí tháng 11/2026" })).toHaveAttribute("href", "/payments?month=2026-11");
    unmount();

    api.getTodayOverview.mockResolvedValue(adminDay);
    renderPage();
    expect(await screen.findByText("Không có em nào còn nợ học phí tháng 12/2026.")).toBeInTheDocument();
  });

  it("offers a retry when loading fails", async () => {
    const user = userEvent.setup();
    api.getTodayOverview.mockRejectedValueOnce(new Error("Mất kết nối"));
    renderPage();

    expect(await screen.findByText("Không tải được trang Hôm nay.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("list", { name: "Buổi học" })).toBeInTheDocument();
    expect(api.getTodayOverview).toHaveBeenCalledTimes(2);
  });

  it("keeps the current data when a background reload fails", async () => {
    const { queryClient } = renderPage();
    await screen.findByRole("list", { name: "Buổi học" });

    api.getTodayOverview.mockRejectedValue(new Error("Mất kết nối"));
    await act(() => queryClient.refetchQueries({ queryKey: keys.today }));
    await settle();

    expect(screen.getByRole("list", { name: "Buổi học" })).toBeInTheDocument();
    expect(screen.queryByText("Không tải được trang Hôm nay.")).not.toBeInTheDocument();
  });

  it("reloads every minute", async () => {
    vi.useFakeTimers();
    try {
      renderPage();
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(api.getTodayOverview).toHaveBeenCalledTimes(1);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(api.getTodayOverview).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("SessionList", () => {
  function renderList(props) {
    return render(
      <MemoryRouter>
        <SessionList label="Buổi học" {...props} />
      </MemoryRouter>,
    );
  }

  it.each([
    [0, 0, "Chưa có học sinh", "Xem buổi"],
    [12, 0, "12 em", "Điểm danh"],
    [12, 5, "5/12 em", "Điểm danh"],
    [12, 12, "Đã điểm danh", "Xem lại"],
  ])("with %i students and %i marked shows %s and %s", (student_count, marked_count, status, action) => {
    renderList({ sessions: [{ ...session, student_count, marked_count }] });

    const item = within(screen.getByRole("list", { name: "Buổi học" })).getByRole("listitem");
    expect(within(item).getByText(status)).toBeInTheDocument();
    expect(within(item).getByRole("link", { name: `${action} Toán 9A lúc 17:30` })).toHaveTextContent(action);
    expect(item).toHaveTextContent("17:30 – 19:00");
    expect(item).toHaveTextContent("Phòng 2");
    expect(item).not.toHaveTextContent("26/12");
  });

  it("shows the weekday and date, also in the link name, when asked", () => {
    renderList({ sessions: [session], showDate: true });

    expect(screen.getByText("Thứ Bảy 26/12")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Điểm danh Toán 9A lúc 17:30 ngày 26/12" })).toBeInTheDocument();
  });
});
