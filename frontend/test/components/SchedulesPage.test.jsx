import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SchedulesPage from "../../src/features/schedules/SchedulesPage.jsx";
import { createQueryClient } from "../../src/lib/queries.js";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  createResource: vi.fn(),
  createSchedules: vi.fn(),
  deleteResource: vi.fn(),
  getWeek: vi.fn(),
  listResource: vi.fn(),
  updateResource: vi.fn(),
}));

vi.mock("../../src/api.js", async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const classes = [{ id: 3, name: "Toán 9A" }, { id: 4, name: "Văn 9" }];
const teachers = [{ id: 7, display_name: "Cô Lan" }];
const math = {
  id: 1, class_id: 3, class_name: "Toán 9A", starts_at: "2026-12-28T17:30:00", ends_at: "2026-12-28T19:00:00", location: "Phòng 2",
  notes: "Mang máy tính", student_count: 18, marked_count: 0, record_count: 0,
  cancelled: false, cancelled_by_name: null, cancel_notified: false, makeup_skipped: false, makeup: null, makeup_for: null,
};
const cancelled = { ...math, id: 2, class_id: 4, class_name: "Văn 9", cancelled: true, cancelled_by_name: "Cô Lan" };
const makeup = {
  ...math, id: 5, starts_at: "2027-01-02T08:00:00", ends_at: "2027-01-02T09:30:00", makeup_for: { id: 8, starts_at: "2026-12-24T17:30:00" },
};
const week = "/schedules?week=2026-12-28";
let weeks;

function deferred() {
  const result = {};
  result.promise = new Promise((resolve, reject) => Object.assign(result, { resolve, reject }));
  return result;
}

function renderPage(entries = [week], { role = "ADMIN" } = {}) {
  const notify = vi.fn();
  const router = createMemoryRouter(
    [{ path: "/schedules", element: <SchedulesPage /> }, { path: "/today", element: <p>Trang Hôm nay</p> }],
    { initialEntries: entries },
  );
  const user = { id: 1, role, ...(role === "TEACHER" && { classes }) };
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SessionContext.Provider value={{ user, notify }}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), notify, router };
}

const path = (router) => router.state.location.pathname + router.state.location.search;
const sessionButton = (name = /17:30.*Toán 9A.*18 em/) => screen.findByRole("button", { name });
const dialog = (name) => screen.findByRole("dialog", { name });

describe("SchedulesPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 26, 9) });
    weeks = { "2026-12-28": [math, cancelled, makeup] };
    api.getWeek.mockImplementation(async ({ from }) => ({ from, date: "2026-12-26", sessions: weeks[from] || [] }));
    api.listResource.mockImplementation(async (name) => ({ classes, users: teachers, schedules: [] })[name]);
  });
  afterEach(() => vi.useRealTimers());

  it("shows the week of the URL and moves between weeks keeping the filters", async () => {
    // Ngày giữa tuần được đưa về thứ Hai.
    const { user, router } = renderPage(["/schedules?week=2027-01-01&class=3&teacher=7"]);
    expect(await screen.findByRole("heading", { name: "28/12 – 03/01" })).toBeInTheDocument();
    expect(api.getWeek).toHaveBeenLastCalledWith({ from: "2026-12-28", classId: "3", teacherId: "7" });

    const monday = await screen.findByRole("region", { name: "Thứ Hai 28/12" });
    expect(within(monday).getByRole("button", { name: /17:30 – 19:00 Toán 9A Phòng 2 18 em/ })).toBeInTheDocument();
    expect(within(monday).getByRole("button", { name: /Văn 9.*Nghỉ · chưa xếp bù/ })).toBeInTheDocument();
    const saturday = screen.getByRole("region", { name: "Thứ Bảy 02/01" });
    expect(within(saturday).getByRole("button", { name: /18 em Bù cho 24\/12/ })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Thứ Ba 29/12" })).getByText("Không có buổi")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tuần sau ›" }));
    expect(path(router)).toBe("/schedules?week=2027-01-04&class=3&teacher=7");
    expect(await screen.findByText("Tuần 04/01 – 10/01 chưa có buổi học.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "‹ Tuần trước" }));
    expect(path(router)).toBe("/schedules?week=2026-12-28&class=3&teacher=7");

    await user.click(screen.getByRole("button", { name: "Tuần này" }));
    expect(path(router)).toBe("/schedules?class=3&teacher=7");
    expect(await screen.findByText("Tuần này chưa có buổi học.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "21/12 – 27/12" })).toBeInTheDocument();
  });

  it("marks today and falls back to this week for a wrong date", async () => {
    weeks["2026-12-21"] = [math];
    renderPage(["/schedules?week=2026-02-31&class=x"]);
    expect(await screen.findByRole("region", { name: "Thứ Bảy 26/12 Hôm nay" })).toBeInTheDocument();
    expect(api.getWeek).toHaveBeenCalledWith({ from: "2026-12-21", classId: "", teacherId: "" });
  });

  it("jumps to the week of a chosen date", async () => {
    const { router } = renderPage(["/schedules?class=3"]);
    const input = await screen.findByLabelText("Xem tuần có ngày");
    expect(input).toHaveValue("2026-12-21");
    // Đang gõ dở năm thì chưa chuyển.
    fireEvent.change(input, { target: { value: "0202-03-10" } });
    expect(path(router)).toBe("/schedules?class=3");
    expect(input).toHaveValue("0202-03-10");

    fireEvent.change(input, { target: { value: "2027-03-10" } });
    expect(await screen.findByRole("heading", { name: "08/03 – 14/03" })).toBeInTheDocument();
    expect(path(router)).toBe("/schedules?class=3&week=2027-03-08");
    // Đang gõ thì giữ nguyên ngày; rời ô mới hiện thứ Hai.
    expect(input).toHaveValue("2027-03-10");
    fireEvent.blur(input);
    expect(input).toHaveValue("2027-03-08");
  });

  it("offers class and teacher filters to admins only", async () => {
    const { user, router } = renderPage([`${week}&session=99`]);
    await screen.findByRole("option", { name: "Cô Lan" });
    await user.selectOptions(screen.getByLabelText("Lớp"), "Toán 9A");
    await user.selectOptions(screen.getByLabelText("Giáo viên"), "Cô Lan");
    expect(path(router)).toBe("/schedules?week=2026-12-28&class=3&teacher=7");
  });

  it("lets a teacher filter by the classes of the account, never by teacher", async () => {
    const { user } = renderPage([`${week}&teacher=7`], { role: "TEACHER" });
    await user.selectOptions(await screen.findByLabelText("Lớp"), "Văn 9");
    await waitFor(() => expect(api.getWeek).toHaveBeenLastCalledWith({ from: "2026-12-28", classId: "4", teacherId: "" }));
    expect(screen.queryByLabelText("Giáo viên")).not.toBeInTheDocument();
    expect(api.listResource).not.toHaveBeenCalled();
  });

  it("opens a session from the URL, and Back closes it with focus on its button", async () => {
    const { user, router } = renderPage(["/today", week]);
    await user.click(await sessionButton());
    expect(path(router)).toBe("/schedules?week=2026-12-28&session=1");
    expect(await dialog("Toán 9A")).toHaveTextContent("Thứ Hai, 28/12/2026");
    await act(() => router.navigate(-1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await sessionButton()).toHaveFocus();

    // Đóng bằng nút không để lại mục lịch sử mở lại hộp thoại.
    await user.click(await sessionButton());
    await user.click(within(await dialog("Toán 9A")).getByRole("button", { name: "Đóng" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await sessionButton()).toHaveFocus();
    await act(() => router.navigate(-1));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
  });

  it("closes a session opened by a link without leaving the page", async () => {
    const { user, router } = renderPage(["/today", `${week}&class=3&session=1`]);
    await user.click(within(await dialog("Toán 9A")).getByRole("button", { name: "Đóng" }));
    expect(path(router)).toBe("/schedules?week=2026-12-28&class=3");
    expect(await sessionButton()).toHaveFocus();
    await act(() => router.navigate(-1));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
  });

  it("invites marking attendance only from the class day on", async () => {
    vi.setSystemTime(new Date(2026, 11, 28, 6));
    api.getWeek.mockResolvedValue({ from: "2026-12-28", date: "2026-12-28", sessions: [math] });
    const { user } = renderPage();
    await user.click(await sessionButton());
    expect(within(await dialog("Toán 9A")).getByRole("link", { name: "Điểm danh" })).toHaveAttribute("href", "/attendance?session=1");
  });

  it("links to the session sheet and lets the user edit and delete a session", async () => {
    api.updateResource.mockImplementation(async () => {
      weeks["2026-12-28"] = [{ ...math, location: "Phòng 5" }, cancelled];
    });
    api.deleteResource.mockImplementation(async () => {
      weeks["2026-12-28"] = [cancelled];
    });
    const { user, notify, router } = renderPage();
    await user.click(await sessionButton());
    expect(within(await dialog("Toán 9A")).getByRole("link", { name: "Xem buổi" })).toHaveAttribute("href", "/attendance?session=1");
    await user.click(screen.getByRole("button", { name: "Sửa" }));
    const form = await dialog("Sửa buổi học");
    await user.clear(within(form).getByLabelText("Địa điểm"));
    await user.type(within(form).getByLabelText("Địa điểm"), "Phòng 5");
    await user.click(within(form).getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.updateResource).toHaveBeenCalledWith("schedules", 1, {
      class_id: 3, starts_at: math.starts_at, ends_at: math.ends_at, location: "Phòng 5", notes: "Mang máy tính",
    });
    expect(notify).toHaveBeenLastCalledWith("Đã lưu thay đổi.");
    expect(await sessionButton(/Toán 9A Phòng 5/)).toHaveFocus();

    await user.click(await sessionButton(/Toán 9A Phòng 5/));
    await user.click(await screen.findByRole("button", { name: "Xóa" }));
    const question = await dialog("Xóa buổi học?");
    expect(api.deleteResource).not.toHaveBeenCalled();
    await user.click(within(question).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.deleteResource).toHaveBeenCalledWith("schedules", 1);
    expect(path(router)).toBe(week);
    // Nút của buổi đã mất: tiêu điểm về tên tuần, không rơi ra ngoài trang.
    expect(screen.getByRole("heading", { name: "28/12 – 03/01" })).toHaveFocus();
  });

  it("offers no attendance or editing for a cancelled session", async () => {
    renderPage([`${week}&session=2`]);
    const opened = await dialog("Văn 9");
    expect(opened).toHaveTextContent("Nghỉ · Cô Lan báo");
    expect(within(opened).getByRole("button", { name: "Xóa" })).toBeInTheDocument();
    expect(within(opened).queryByRole("button", { name: "Sửa" })).not.toBeInTheDocument();
    expect(within(opened).queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps the form open with its values when saving fails", async () => {
    api.createResource.mockRejectedValue(new Error("Mất kết nối"));
    const { user, notify } = renderPage([`${week}&class=3`]);
    await screen.findByRole("option", { name: "Toán 9A" });
    await user.click(screen.getByRole("button", { name: "Thêm buổi" }));
    const form = await dialog("Thêm buổi học");
    expect(within(form).getByLabelText("Lớp")).toHaveValue("3");
    fireEvent.change(within(form).getByLabelText("Bắt đầu"), { target: { value: "2026-12-30T17:30" } });
    fireEvent.change(within(form).getByLabelText("Kết thúc"), { target: { value: "2026-12-30T19:00" } });
    await user.type(within(form).getByLabelText("Ghi chú"), "Ôn tập");
    await user.click(within(form).getByRole("button", { name: "Lưu thay đổi" }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith("Mất kết nối", "error"));
    expect(api.createResource).toHaveBeenCalledWith("schedules", {
      class_id: 3, starts_at: "2026-12-30T17:30:00", ends_at: "2026-12-30T19:00:00", location: "", notes: "Ôn tập",
    });
    await waitFor(() => expect(within(form).getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled());
    expect(form).toBeInTheDocument();
    expect(within(form).getByLabelText("Ghi chú")).toHaveValue("Ôn tập");
  });

  describe("saving a session outside the shown week", () => {
    const set = (form, name, value) => fireEvent.change(within(form).getByLabelText(name), { target: { value } });
    const saveForm = async (user, form, day, className) => {
      set(form, "Bắt đầu", `${day}T17:30`);
      set(form, "Kết thúc", `${day}T19:00`);
      if (className) await user.selectOptions(within(form).getByLabelText("Lớp"), className);
      await user.click(within(form).getByRole("button", { name: "Lưu thay đổi" }));
      await waitFor(() => expect(form).not.toBeInTheDocument());
    };
    const openAdd = async (user) => {
      await screen.findByRole("option", { name: "Toán 9A" });
      await user.click(screen.getByRole("button", { name: "Thêm buổi" }));
      return dialog("Thêm buổi học");
    };
    beforeEach(() => {
      api.createResource.mockImplementation(async (_resource, body) => ({ id: 30, ...body }));
      api.updateResource.mockImplementation(async (_resource, id, body) => ({ id, ...body }));
    });

    it("goes to the week of an added session, keeping the filters and Back", async () => {
      const { user, notify, router } = renderPage(["/today", `${week}&class=3&teacher=7`]);
      await saveForm(user, await openAdd(user), "2027-01-04");
      expect(await screen.findByRole("heading", { name: "04/01 – 10/01" })).toBeInTheDocument();
      expect(path(router)).toBe("/schedules?week=2027-01-04&class=3&teacher=7");
      expect(notify).toHaveBeenLastCalledWith("Đã lưu buổi học ngày 04/01.");
      await act(() => router.navigate(-1));
      expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
    });

    it("goes to the week a session was moved to, and Back returns to the old week without the dialog", async () => {
      const { user, router } = renderPage(["/today", `${week}&class=3`]);
      await user.click(await sessionButton());
      await user.click(await screen.findByRole("button", { name: "Sửa" }));
      await saveForm(user, await dialog("Sửa buổi học"), "2027-01-05");
      await waitFor(() => expect(screen.getByRole("heading", { name: "04/01 – 10/01" })).toHaveFocus());
      expect(path(router)).toBe("/schedules?week=2027-01-04&class=3");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await act(() => router.navigate(-1));
      expect(path(router)).toBe(`${week}&class=3`);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("stays in the week for a session added to it", async () => {
      const { user, notify, router } = renderPage([week]);
      await saveForm(user, await openAdd(user), "2026-12-30", "Toán 9A");
      expect(path(router)).toBe(week);
      expect(notify).toHaveBeenLastCalledWith("Đã lưu thay đổi.");
    });

    it("names the date when the class filter hides the saved session", async () => {
      const { user, notify, router } = renderPage([`${week}&class=3`]);
      await saveForm(user, await openAdd(user), "2027-01-04", "Văn 9");
      expect(path(router)).toBe("/schedules?week=2027-01-04&class=3");
      expect(await screen.findByText("Tuần 04/01 – 10/01 chưa có buổi học.")).toBeInTheDocument();
      expect(notify).toHaveBeenLastCalledWith("Đã lưu buổi học ngày 04/01.");

      await saveForm(user, await openAdd(user), "2027-01-06", "Văn 9");
      expect(path(router)).toBe("/schedules?week=2027-01-04&class=3");
      expect(notify).toHaveBeenLastCalledWith("Đã lưu buổi học ngày 06/01.");
    });
  });

  it("does not leave the page when Back is pressed while saving", async () => {
    const request = deferred();
    api.updateResource.mockReturnValue(request.promise);
    const { user, notify, router } = renderPage(["/today", week]);
    await user.click(await sessionButton());
    await user.click(await screen.findByRole("button", { name: "Sửa" }));
    await user.click(within(await dialog("Sửa buổi học")).getByRole("button", { name: "Lưu thay đổi" }));
    await act(() => router.navigate(-1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => request.resolve({}));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Đã lưu thay đổi."));
    await waitFor(() => expect(api.getWeek).toHaveBeenCalledTimes(2));
    expect(path(router)).toBe(week);
  });

  it("loads every session before opening the weekly pattern dialog", async () => {
    const request = deferred();
    api.listResource.mockImplementation((name) => (name === "schedules" ? request.promise : Promise.resolve({ classes, users: teachers }[name])));
    api.createSchedules.mockResolvedValue({ created: 1, skipped: 2 });
    const { user, notify } = renderPage();
    await user.click(await screen.findByRole("button", { name: "Tạo lịch theo tuần" }));
    expect(api.listResource).toHaveBeenCalledWith("schedules");
    expect(screen.getByRole("button", { name: "Đang mở…" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await act(async () => request.resolve([{ class_id: 3, starts_at: "2027-01-04T17:30:00", ends_at: "2027-01-04T19:00:00", cancelled_at: null }]));
    const form = await dialog("Tạo lịch theo tuần");
    await user.selectOptions(within(form).getByLabelText("Lớp"), "3");
    await user.click(within(form).getByRole("button", { name: "Thứ Hai" }));
    for (const [label, value] of [["Giờ bắt đầu", "17:30"], ["Giờ kết thúc", "19:00"], ["Từ ngày", "2027-01-04"], ["Đến ngày", "2027-01-11"]]) {
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    }
    expect(within(form).getByRole("checkbox", { name: /04\/01\/2027.*trùng buổi đã có/ })).toBeDisabled();
    await user.click(within(form).getByRole("button", { name: "Tạo 1 buổi học" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.createSchedules).toHaveBeenCalledWith({
      class_id: 3, location: "", sessions: [{ starts_at: "2027-01-11T17:30", ends_at: "2027-01-11T19:00" }],
    });
    expect(notify).toHaveBeenCalledWith("Đã tạo 1 buổi học. Bỏ qua 2 buổi trùng giờ.");
    expect(screen.getByRole("button", { name: "Tạo lịch theo tuần" })).toHaveFocus();
  });

  it("reports when the sessions for the weekly pattern cannot be loaded", async () => {
    api.listResource.mockImplementation(async (name) => {
      if (name === "schedules") throw new Error("Mất kết nối");
      return { classes, users: teachers }[name];
    });
    const { user, notify } = renderPage();
    await user.click(await screen.findByRole("button", { name: "Tạo lịch theo tuần" }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Mất kết nối", "error"));
    expect(await screen.findByRole("button", { name: "Tạo lịch theo tuần" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps week navigation when the week cannot be loaded, and retries", async () => {
    api.getWeek.mockRejectedValueOnce(new Error("Mất kết nối"));
    const { user } = renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được lịch học.");
    expect(screen.getByRole("button", { name: "Tuần sau ›" })).toBeEnabled();
    expect(screen.queryByText(/chưa có buổi học/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await sessionButton()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("retries the class list when it cannot be loaded", async () => {
    let fail = true;
    api.listResource.mockImplementation(async (name) => {
      if (name === "classes" && fail) throw new Error("Mất kết nối");
      return { classes, users: teachers }[name];
    });
    const { user } = renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được danh sách lớp và giáo viên.");
    expect(await sessionButton()).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("option", { name: "Toán 9A" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores a session id that is not in this week", async () => {
    const { user } = renderPage([`${week}&session=99`]);
    expect(await sessionButton()).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(await sessionButton());
    expect(await dialog("Toán 9A")).toBeInTheDocument();
  });

  it("keeps the week visible under the error when a reload fails", async () => {
    api.deleteResource.mockResolvedValue(undefined);
    const { user } = renderPage([`${week}&session=1`]);
    await user.click(within(await dialog("Toán 9A")).getByRole("button", { name: "Xóa" }));
    api.getWeek.mockRejectedValue(new Error("Mất kết nối"));
    await user.click(within(await dialog("Xóa buổi học?")).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được lịch học.");
    expect(await sessionButton(/Văn 9/)).toBeInTheDocument();
  });

  it("closes the session dialog with Escape and leaves no dead history entry", async () => {
    const { user, router } = renderPage(["/today", week]);
    await user.click(await sessionButton());
    const opened = await dialog("Toán 9A");
    await waitFor(() => expect(opened).toContainElement(document.activeElement));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(opened).not.toBeInTheDocument());
    expect(path(router)).toBe(week);
    await act(() => router.navigate(-1));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
  });

  it("opens a session once on a double click", async () => {
    const { user, router } = renderPage(["/today", week]);
    await user.dblClick(await sessionButton());
    const opened = await dialog("Toán 9A");
    await act(() => router.navigate(-1));
    expect(opened).not.toBeInTheDocument();
    expect(path(router)).toBe(week);
  });

  it("shows the active filters even when their lists are missing", async () => {
    api.listResource.mockRejectedValue(new Error("Mất kết nối"));
    renderPage([`${week}&class=3&teacher=7`]);
    await screen.findByRole("alert");
    expect(screen.getByLabelText("Lớp")).toHaveDisplayValue("Lớp đang lọc");
    expect(screen.getByLabelText("Giáo viên")).toHaveDisplayValue("Giáo viên đang lọc");
  });
});
