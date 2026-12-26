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
  createResource: vi.fn(),
  getTodayOverview: vi.fn(),
  markAbsenceNotified: vi.fn(),
  markCancelNotified: vi.fn(),
  setMakeupSkipped: vi.fn(),
  undoAbsenceNotified: vi.fn(),
  undoCancelNotified: vi.fn(),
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

const cancelled = {
  ...session, id: 7, starts_at: "2026-12-24T17:30:00", ends_at: "2026-12-24T19:00:00", record_count: 0,
  cancelled: true, cancelled_by_name: "Cô Lan", cancel_notified: false, makeup_skipped: false, makeup: null, makeup_for: null,
};
const secondCancelled = { ...cancelled, id: 8, class_name: "Văn 9", cancelled_by_name: null };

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

  it("shows the next session under a day of cancelled sessions", async () => {
    api.getTodayOverview.mockResolvedValue({
      ...emptyDay,
      sessions: [{ ...cancelled, starts_at: session.starts_at, ends_at: session.ends_at }],
      next_session: { ...session, id: 2, starts_at: "2026-12-28T17:30:00", ends_at: "2026-12-28T19:00:00" },
    });
    renderPage();

    expect(await screen.findByRole("list", { name: "Buổi học" })).toHaveTextContent("Nghỉ · chưa xếp bù");
    expect(screen.getByRole("heading", { name: "Buổi kế tiếp" })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Buổi kế tiếp" })).getByRole("link")).toHaveAccessibleName(
      "Xem buổi Toán 9A lúc 17:30 ngày 28/12",
    );
    expect(screen.queryByText("Hôm nay không có buổi học.")).not.toBeInTheDocument();
  });

  describe("cancellations", () => {
    const title = "Buổi nghỉ cần xử lý";
    let rows;
    const list = () => screen.findByRole("list", { name: title });
    const row = async (index = 0) => within(await list()).getAllByRole("listitem")[index];
    const inRow = async (name, index) => within(await row(index)).getByRole("button", { name });
    // Máy chủ giả: sửa một buổi, và chỉ trả những buổi còn việc phải làm. Trả lời ở lượt sau như mạng thật.
    const change = async (id, changes) => {
      await new Promise((resolve) => setTimeout(resolve));
      rows = rows.map((item) => (item.id === id ? { ...item, ...changes } : item));
    };

    beforeEach(() => {
      rows = [cancelled, secondCancelled];
      api.getTodayOverview.mockImplementation(async () => ({
        ...adminDay,
        cancellations: rows.filter((item) => !item.cancel_notified || !(item.makeup || item.makeup_skipped)),
      }));
      api.markCancelNotified.mockReset().mockImplementation((id) => change(id, { cancel_notified: true }));
      api.undoCancelNotified.mockReset().mockImplementation((id) => change(id, { cancel_notified: false }));
      api.setMakeupSkipped.mockReset().mockImplementation((id, makeup_skipped) => change(id, { makeup_skipped }));
      api.createResource.mockReset().mockImplementation(async (_resource, body) => {
        await change(body.makeup_for, { makeup: { id: 20, starts_at: body.starts_at } });
        return { id: 20, ...body };
      });
    });

    it("keeps a cancellation listed until it is reported and settled", async () => {
      const user = userEvent.setup();
      renderPage();
      const first = await row();
      expect(first).toHaveTextContent("Toán 9A");
      expect(first).toHaveTextContent("Thứ Năm 24/12 17:30");
      expect(first).toHaveTextContent("Cô Lan báo nghỉ");
      expect(await row(1)).not.toHaveTextContent("báo nghỉ");
      const headings = screen.getAllByRole("heading").map((heading) => heading.textContent);
      expect(headings.indexOf(title)).toBe(headings.indexOf("Vắng cần báo phụ huynh") + 1);
      expect(await inRow("Đã báo phụ huynh")).toHaveAccessibleDescription(/Toán 9A.*24\/12 17:30/);

      await user.click(await inRow("Đã báo phụ huynh"));
      expect(await within(first).findByText("✓ Đã báo phụ huynh")).toBeInTheDocument();
      expect(within(first).queryByRole("button", { name: "Đã báo phụ huynh" })).not.toBeInTheDocument();

      await user.click(await inRow("Không cần bù"));
      await waitFor(() => expect(first).not.toBeInTheDocument());
      expect(api.setMakeupSkipped).toHaveBeenCalledWith(7, true);

      // Chọn không cần bù trước: buổi vẫn còn vì chưa báo phụ huynh.
      await user.click(await inRow("Không cần bù"));
      expect(await within(await row()).findByText("✓ Không cần bù")).toBeInTheDocument();
      expect(within(await row()).queryByRole("button", { name: "Xếp buổi bù" })).not.toBeInTheDocument();
      await user.click(await inRow("Đã báo phụ huynh"));
      await waitFor(() => expect(screen.queryByRole("heading", { name: title })).not.toBeInTheDocument());
      // Cả mục biến mất: tiêu điểm về tiêu đề ngay phía trên.
      await waitFor(() => expect(screen.getByRole("heading", { name: "Vắng cần báo phụ huynh" })).toHaveFocus());
    });

    it("undoes a reported cancellation from the toast", async () => {
      const user = userEvent.setup();
      const { notify } = renderPage();
      await user.click(await inRow("Đã báo phụ huynh"));
      await within(await row()).findByText("✓ Đã báo phụ huynh");
      expect(notify).toHaveBeenCalledExactlyOnceWith(
        "Đã báo phụ huynh lớp Toán 9A nghỉ ngày 24/12.", "success", { label: "Hoàn tác", onClick: expect.any(Function) },
      );

      act(() => notify.mock.calls[0][2].onClick());
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh")).toBeEnabled());
      expect(api.undoCancelNotified).toHaveBeenCalledWith(7);
      expect(notify).toHaveBeenCalledTimes(1);
    });

    it("undoes a no-makeup choice from the toast after the row has left the list", async () => {
      const user = userEvent.setup();
      rows = [{ ...cancelled, cancel_notified: true }];
      const { notify } = renderPage();
      await user.click(await inRow("Không cần bù"));
      await waitFor(() => expect(screen.queryByRole("heading", { name: title })).not.toBeInTheDocument());
      expect(notify).toHaveBeenCalledExactlyOnceWith(
        "Đã ghi buổi này không cần bù.", "success", { label: "Hoàn tác", onClick: expect.any(Function) },
      );

      act(() => notify.mock.calls[0][2].onClick());
      expect(await inRow("Xếp buổi bù")).toBeInTheDocument();
      expect(api.setMakeupSkipped).toHaveBeenLastCalledWith(7, false);
      expect(notify).toHaveBeenCalledTimes(1);
    });

    it("waits for the running action before undoing a no-makeup choice", async () => {
      const user = userEvent.setup();
      const { notify } = renderPage();
      await user.click(await inRow("Không cần bù"));
      await within(await row()).findByText("✓ Không cần bù");
      const request = deferred();
      api.markCancelNotified.mockReturnValueOnce(request.promise);
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh")).toBeEnabled());
      await user.click(await inRow("Đã báo phụ huynh"));
      await act(async () => notify.mock.calls[0][2].onClick());
      expect(api.setMakeupSkipped).toHaveBeenCalledTimes(1);
      await act(async () => request.resolve());
      await waitFor(() => expect(api.setMakeupSkipped).toHaveBeenLastCalledWith(7, false));
    });

    it("says when the makeup was cancelled too", async () => {
      rows = [{ ...cancelled, makeup: { id: 20, starts_at: "2027-01-02T17:30:00", cancelled: true } }];
      renderPage();
      const status = within(await row()).getByText("Buổi bù 02/01 cũng nghỉ");
      expect(status).not.toHaveClass("is-done");
      expect(within(await row()).queryByRole("button", { name: "Xếp buổi bù" })).not.toBeInTheDocument();
    });

    describe("a makeup form whose session was settled elsewhere", () => {
      const elsewhere = "Buổi nghỉ này vừa được xử lý ở nơi khác.";
      const openForm = async (user) => {
        await user.click(await inRow("Xếp buổi bù"));
        return screen.findByRole("dialog", { name: "Xếp buổi bù cho 24/12" });
      };
      const save = async (user, form) => {
        fireEvent.change(within(form).getByLabelText("Bắt đầu"), { target: { value: "2027-01-02T17:30" } });
        await user.click(within(form).getByRole("button", { name: "Lưu thay đổi" }));
      };

      it.each([
        ["scheduled the makeup", () => change(7, { makeup: { id: 20, starts_at: "2027-01-03T08:00:00" } })],
        ["undid the cancellation", async () => { rows = [secondCancelled]; }],
      ])("closes with an explanation when someone else %s", async (_name, handleElsewhere) => {
        const { notify, queryClient } = renderPage();
        const form = await openForm(userEvent.setup());
        await handleElsewhere();
        await act(() => queryClient.invalidateQueries({ queryKey: keys.today }));
        await waitFor(() => expect(form).not.toBeInTheDocument());
        expect(notify).toHaveBeenCalledExactlyOnceWith(elsewhere, "error");
      });

      it("stays quiet after the user's own save, and after closing the form", async () => {
        const user = userEvent.setup();
        const { notify, queryClient } = renderPage();
        const closed = await openForm(user);
        await user.click(within(closed).getByRole("button", { name: "Hủy" }));
        await change(7, { cancel_notified: true });
        await act(() => queryClient.invalidateQueries({ queryKey: keys.today }));
        const form = await openForm(user);
        await save(user, form);
        await waitFor(() => expect(form).not.toBeInTheDocument());
        await waitFor(async () => expect(within(await list()).getAllByRole("listitem")).toHaveLength(1));
        await settle();
        expect(notify).toHaveBeenCalledExactlyOnceWith("Đã xếp buổi bù.");
      });

      it("explains it after a save that never reached the server", async () => {
        const user = userEvent.setup();
        api.createResource.mockImplementationOnce(async () => {
          rows = [secondCancelled];
          throw new Error("Mất kết nối");
        });
        const { notify } = renderPage();
        const form = await openForm(user);
        await save(user, form);
        await waitFor(() => expect(form).not.toBeInTheDocument());
        expect(notify.mock.calls).toEqual([["Mất kết nối", "error"], [elsewhere, "error"]]);
      });
    });

    it("schedules a makeup from the today page", async () => {
      const user = userEvent.setup();
      rows = [cancelled, { ...secondCancelled, cancel_notified: true }];
      const { notify } = renderPage();
      const schedule = async (index) => {
        const button = await inRow("Xếp buổi bù", index);
        await waitFor(() => expect(button).toBeEnabled());
        await user.click(button);
        const form = await screen.findByRole("dialog", { name: "Xếp buổi bù cho 24/12" });
        fireEvent.change(within(form).getByLabelText("Bắt đầu"), { target: { value: "2027-01-02T17:30" } });
        expect(within(form).getByLabelText("Kết thúc")).toHaveValue("2027-01-02T19:00");
        await user.click(within(form).getByRole("button", { name: "Lưu thay đổi" }));
        await waitFor(() => expect(form).not.toBeInTheDocument());
      };

      await schedule(0);
      expect(api.createResource).toHaveBeenCalledWith("schedules", {
        class_id: 3, starts_at: "2027-01-02T17:30:00", ends_at: "2027-01-02T19:00:00", location: "Phòng 2", notes: "", makeup_for: 7,
      });
      expect(notify).toHaveBeenLastCalledWith("Đã xếp buổi bù.");
      expect(await within(await row()).findByText("✓ Bù 02/01")).toBeInTheDocument();
      expect(within(await row()).queryByRole("button", { name: "Không cần bù" })).not.toBeInTheDocument();
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh")).toHaveFocus());

      // Buổi thứ hai đã báo phụ huynh: xếp bù xong thì rời danh sách.
      await schedule(1);
      await waitFor(async () => expect(within(await list()).getAllByRole("listitem")).toHaveLength(1));
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh")).toHaveFocus());
    });

    it("closes the makeup form when someone else scheduled it first", async () => {
      const user = userEvent.setup();
      api.createResource.mockImplementation(async (_resource, body) => {
        await change(body.makeup_for, { makeup: { id: 20, starts_at: "2027-01-03T08:00:00" } });
        throw Object.assign(new Error("Buổi nghỉ này đã có buổi bù."), { status: 409 });
      });
      const { notify } = renderPage();
      await user.click(await inRow("Xếp buổi bù"));
      const form = await screen.findByRole("dialog", { name: "Xếp buổi bù cho 24/12" });
      fireEvent.change(within(form).getByLabelText("Bắt đầu"), { target: { value: "2027-01-02T17:30" } });
      await user.click(within(form).getByRole("button", { name: "Lưu thay đổi" }));

      await waitFor(() => expect(form).not.toBeInTheDocument());
      await settle();
      // Câu của máy chủ đã nói rõ lý do: không báo thêm lần nữa.
      expect(notify).toHaveBeenCalledExactlyOnceWith("Buổi nghỉ này đã có buổi bù.", "error");
      expect(await row()).toHaveTextContent("✓ Bù 03/01");
    });

    it("keeps focus in the makeup form when saving fails, then saves on retry", async () => {
      const user = userEvent.setup();
      const { notify } = renderPage();
      const open = async () => {
        await user.click(await inRow("Xếp buổi bù"));
        const form = await screen.findByRole("dialog", { name: "Xếp buổi bù cho 24/12" });
        fireEvent.change(within(form).getByLabelText("Bắt đầu"), { target: { value: "2027-01-02T17:30" } });
        return form;
      };
      const failSave = async (form) => {
        const request = deferred();
        api.createResource.mockReturnValueOnce(request.promise);
        const save = within(form).getByRole("button", { name: "Lưu thay đổi" });
        await user.click(save);
        await waitFor(() => expect(save).toBeDisabled());
        // Trình duyệt thật bỏ tiêu điểm khỏi nút bị khóa; jsdom thì không, và cũng bỏ qua blur() trên nút đó.
        act(() => {
          form.focus();
          form.blur();
        });
        expect(document.body).toHaveFocus();
        await act(async () => request.reject(new Error("Mất kết nối")));
        await waitFor(() => expect(save).toBeEnabled());
        expect(notify).toHaveBeenLastCalledWith("Mất kết nối", "error");
        expect(form).toContainElement(document.activeElement);
      };

      const first = await open();
      await failSave(first);
      await user.keyboard("{Escape}");
      expect(first).not.toBeInTheDocument();
      expect(await inRow("Xếp buổi bù")).toHaveFocus();

      const second = await open();
      await failSave(second);
      await user.click(within(second).getByRole("button", { name: "Lưu thay đổi" }));
      await waitFor(() => expect(second).not.toBeInTheDocument());
      expect(await within(await row()).findByText("✓ Bù 02/01")).toBeInTheDocument();
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh")).toHaveFocus());
    });

    it("forgets the makeup button once the form is closed without saving", async () => {
      const user = userEvent.setup();
      const { notify } = renderPage();
      await user.click(await inRow("Đã báo phụ huynh"));
      await within(await row()).findByText("✓ Đã báo phụ huynh");
      await waitFor(async () => expect(await inRow("Xếp buổi bù")).toBeEnabled());
      await user.click(await inRow("Xếp buổi bù"));
      const form = await screen.findByRole("dialog", { name: "Xếp buổi bù cho 24/12" });
      await user.click(within(form).getByRole("button", { name: "Hủy" }));
      expect(await inRow("Xếp buổi bù")).toHaveFocus();

      // Việc chạy từ thông báo không liên quan tới nút đó nữa.
      act(() => document.activeElement.blur());
      act(() => notify.mock.calls[0][2].onClick());
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh")).toBeEnabled());
      await settle();
      expect(document.body).toHaveFocus();
    });

    it("moves focus to the next class after reporting, and back to the button when reporting fails", async () => {
      const user = userEvent.setup();
      renderPage();
      (await inRow("Đã báo phụ huynh")).focus();
      await user.keyboard("{Enter}");
      await within(await row()).findByText("✓ Đã báo phụ huynh");
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh", 1)).toHaveFocus());

      api.markCancelNotified.mockRejectedValueOnce(new Error("Mất kết nối"));
      await user.keyboard("{Enter}");
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh", 1)).toBeEnabled());
      expect(await inRow("Đã báo phụ huynh", 1)).toHaveFocus();

      await user.click(await inRow("Không cần bù", 1));
      await within(await row(1)).findByText("✓ Không cần bù");
      await waitFor(async () => expect(await inRow("Đã báo phụ huynh", 1)).toHaveFocus());
    });

    it("ignores double clicks and a held Enter key, and locks every row while one is saved", async () => {
      const user = userEvent.setup();
      const request = deferred();
      api.markCancelNotified.mockReturnValue(request.promise);
      renderPage();
      for (const name of ["Đã báo phụ huynh", "Xếp buổi bù", "Không cần bù"]) {
        const button = await inRow(name);
        fireEvent.click(button, { detail: 2 });
        expect(fireEvent.keyDown(button, { key: "Enter", repeat: true })).toBe(false);
      }
      expect(api.markCancelNotified).not.toHaveBeenCalled();
      expect(api.setMakeupSkipped).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      await user.click(await inRow("Đã báo phụ huynh"));
      for (const button of within(await list()).getAllByRole("button")) await waitFor(() => expect(button).toBeDisabled());
      await act(async () => request.resolve());
    });

    it("hides the cancellation section from teachers and when it is empty", async () => {
      rows = [];
      const { unmount } = renderPage();
      await screen.findByRole("list", { name: "Buổi học" });
      expect(screen.queryByRole("heading", { name: title })).not.toBeInTheDocument();
      unmount();

      // Máy chủ không gửi cancellations cho giáo viên.
      api.getTodayOverview.mockResolvedValue({ ...emptyDay, sessions: [cancelled] });
      renderPage({ role: "TEACHER" });
      await screen.findByRole("list", { name: "Buổi học" });
      expect(screen.queryByRole("heading", { name: title })).not.toBeInTheDocument();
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

  it("labels a cancelled session and links it to the week view instead of attendance", () => {
    const makeup = { id: 20, starts_at: "2027-01-02T17:30:00" };
    renderList({
      upcoming: true,
      sessions: [
        cancelled,
        { ...cancelled, id: 9, makeup },
        { ...cancelled, id: 10, makeup_skipped: true },
        { ...session, id: 20, makeup_for: { id: 9, starts_at: cancelled.starts_at } },
      ],
    });

    const items = screen.getAllByRole("listitem");
    expect(within(items[0]).getByText("Nghỉ · chưa xếp bù")).toBeInTheDocument();
    expect(within(items[1]).getByText("Nghỉ · bù 02/01")).toBeInTheDocument();
    expect(within(items[2]).getByText("Nghỉ · không cần bù")).toBeInTheDocument();
    const link = within(items[0]).getByRole("link", { name: "Xem trong lịch Toán 9A lúc 17:30" });
    expect(link).toHaveTextContent(/^Xem trong lịch$/);
    expect(link).toHaveAttribute("href", "/schedules?week=2026-12-21&session=7");
    expect(within(items[0]).queryByRole("link", { name: /Điểm danh/ })).not.toBeInTheDocument();
    expect(within(items[3]).getByText("Bù cho 24/12")).toBeInTheDocument();
    expect(items[0]).not.toHaveTextContent("Bù cho");
  });

  it("shows the weekday and date, also in the link name, when asked", () => {
    renderList({ sessions: [session], showDate: true });

    expect(screen.getByText("Thứ Bảy 26/12")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Điểm danh Toán 9A lúc 17:30 ngày 26/12" })).toBeInTheDocument();
  });
});
