import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SchedulesPage from "../../src/features/schedules/SchedulesPage.jsx";
import useSessionActions from "../../src/features/schedules/useSessionActions.js";
import { createQueryClient, keys } from "../../src/lib/queries.js";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  cancelSession: vi.fn(),
  clearAttendance: vi.fn(),
  createResource: vi.fn(),
  deleteResource: vi.fn(),
  getWeek: vi.fn(),
  listResource: vi.fn(),
  markCancelNotified: vi.fn(),
  restoreSession: vi.fn(),
  setMakeupSkipped: vi.fn(),
  undoCancelNotified: vi.fn(),
  updateResource: vi.fn(),
}));

vi.mock("../../src/api.js", async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const classes = [{ id: 3, name: "Toán 9A" }, { id: 4, name: "Văn 9" }];
const math = {
  id: 1, class_id: 3, class_name: "Toán 9A", starts_at: "2026-12-24T17:30:00", ends_at: "2026-12-24T19:00:00", location: "Phòng 2",
  notes: "", student_count: 18, marked_count: 0, record_count: 0,
  cancelled: false, cancelled_by_name: null, cancel_notified: false, makeup_skipped: false, makeup: null, makeup_for: null,
};
const off = { ...math, cancelled: true, cancelled_by_name: "Cô Lan" };
const makeup = {
  ...math, id: 5, starts_at: "2027-01-02T17:30:00", ends_at: "2027-01-02T19:00:00", makeup_for: { id: 1, starts_at: math.starts_at },
};
const week = "/schedules?week=2026-12-21";
let sessions;

// Máy chủ giả: đổi buổi học đang lưu. Trả lời ở lượt sau như mạng thật, để trạng thái đang chờ kịp hiện.
const change = async (id, changes) => {
  await new Promise((resolve) => setTimeout(resolve));
  sessions = sessions.map((session) => (session.id === id ? { ...session, ...changes } : session));
};
const refuse = (message, changes) => async (id) => {
  await change(id, changes);
  throw Object.assign(new Error(message), { status: 409 });
};

function deferred() {
  const result = {};
  result.promise = new Promise((resolve, reject) => Object.assign(result, { resolve, reject }));
  return result;
}

function renderPage(entries = [`${week}&session=1`], { role = "ADMIN", page = <SchedulesPage /> } = {}) {
  const notify = vi.fn();
  const router = createMemoryRouter(
    [{ path: "/schedules", element: page }, { path: "/today", element: <p>Trang Hôm nay</p> }],
    { initialEntries: entries },
  );
  const client = createQueryClient();
  const user = { id: 1, role, ...(role === "TEACHER" && { classes }) };
  render(
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={{ user, notify }}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), notify, router, client };
}

const path = (router) => router.state.location.pathname + router.state.location.search;
const dialog = (name = "Toán 9A") => screen.findByRole("dialog", { name });
const press = async (user, name, inside) => user.click(await within(inside ?? (await dialog())).findByRole("button", { name }));

describe("SessionDialog", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23, 9) });
    sessions = [math];
    api.getWeek.mockImplementation(async ({ from }) => {
      const end = new Date(Date.parse(from) + 7 * 86_400_000).toISOString().slice(0, 10);
      return { from, date: "2026-12-23", sessions: sessions.filter(({ starts_at: at }) => at >= from && at < end) };
    });
    api.listResource.mockImplementation(async (name) => ({ classes, users: [], schedules: [] })[name]);
    api.cancelSession.mockImplementation(async (id, skipped) => change(id, { cancelled: true, cancelled_by_name: "Cô Lan", makeup_skipped: skipped }));
    api.restoreSession.mockImplementation(async (id) => change(id, math));
    api.setMakeupSkipped.mockImplementation(async (id, skipped) => change(id, { makeup_skipped: skipped }));
    api.clearAttendance.mockImplementation(async (id) => change(id, { marked_count: 0, record_count: 0 }));
    api.createResource.mockImplementation(async (_resource, body) => {
      const row = { ...math, ...body, id: 5 };
      await change(body.makeup_for, { makeup: { id: 5, starts_at: row.starts_at } });
      sessions = [...sessions, { ...row, makeup_for: { id: 1, starts_at: math.starts_at } }];
      return row;
    });
  });
  afterEach(() => vi.useRealTimers());

  it("cancels a session, with or without needing a makeup", async () => {
    const { user, notify, router } = renderPage();
    await press(user, "Báo nghỉ");
    let question = await dialog("Báo nghỉ buổi học?");
    expect(question).toHaveTextContent("Toán 9A lúc 17:30 ngày 24/12/2026");
    expect(within(question).getByRole("checkbox", { name: "Không cần dạy bù (ví dụ ngày lễ)" })).not.toBeChecked();
    expect(api.cancelSession).not.toHaveBeenCalled();
    await press(user, "Báo nghỉ buổi này", question);

    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(api.cancelSession).toHaveBeenLastCalledWith(1, false);
    expect(notify).toHaveBeenLastCalledWith("Đã báo nghỉ buổi học.");
    const opened = await dialog();
    expect(opened).toHaveTextContent("Nghỉ · Cô Lan báo");
    expect(opened).toHaveTextContent("Chưa xếp bù");
    expect(opened).toHaveTextContent("Chưa báo phụ huynh");
    expect(within(opened).queryByRole("link", { name: "Điểm danh" })).not.toBeInTheDocument();
    expect(within(opened).queryByRole("button", { name: "Sửa" })).not.toBeInTheDocument();
    // Nút vừa bấm đã mất: tiêu điểm phải ở lại trong hộp thoại để Esc còn tác dụng.
    await waitFor(() => expect(opened).toHaveFocus());
    expect(path(router)).toBe(`${week}&session=1`);

    await press(user, "Hoàn tác báo nghỉ");
    await press(user, "Hoàn tác báo nghỉ", await dialog("Hoàn tác báo nghỉ?"));
    await press(user, "Báo nghỉ");
    question = await dialog("Báo nghỉ buổi học?");
    await user.click(within(question).getByRole("checkbox"));
    await press(user, "Báo nghỉ buổi này", question);
    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(api.cancelSession).toHaveBeenLastCalledWith(1, true);
    expect(await dialog()).toHaveTextContent("Không cần bù");
    expect(await dialog()).not.toHaveTextContent("Chưa xếp bù");
  });

  it("switches between needing a makeup and not", async () => {
    sessions = [{ ...off, cancelled_by_name: null, cancel_notified: true }];
    const { user } = renderPage();
    const opened = await dialog();
    expect(opened).toHaveTextContent("Nghỉ");
    expect(opened).not.toHaveTextContent("Nghỉ ·");
    expect(opened).toHaveTextContent("Đã báo phụ huynh");
    for (const name of ["Xếp buổi bù", "Hoàn tác báo nghỉ", "Xóa"]) expect(within(opened).getByRole("button", { name })).toBeEnabled();
    expect(opened).not.toHaveTextContent("hãy xóa buổi bù trước");
    await press(user, "Không cần bù");
    expect(api.setMakeupSkipped).toHaveBeenLastCalledWith(1, true);
    await press(user, "Cần dạy bù");
    expect(api.setMakeupSkipped).toHaveBeenLastCalledWith(1, false);
    expect(await within(opened).findByRole("button", { name: "Không cần bù" })).toBeInTheDocument();
  });

  it("lets an admin clear attendance with the count shown, then cancel", async () => {
    // Lượt của em đã rời lớp không nằm trong marked_count.
    sessions = [{ ...math, marked_count: 0, record_count: 2 }];
    const { user } = renderPage();
    expect(within(await dialog()).queryByRole("button", { name: "Báo nghỉ" })).not.toBeInTheDocument();
    await press(user, "Xóa điểm danh buổi này");
    const question = await dialog("Xóa điểm danh buổi này?");
    expect(question).toHaveTextContent("2 lượt điểm danh");
    expect(question).toHaveTextContent('Dấu "Đã báo" của các em vắng cũng mất');
    await press(user, "Xóa điểm danh", question);
    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(api.clearAttendance).toHaveBeenCalledWith(1, 2);
    await press(user, "Báo nghỉ");
    await press(user, "Báo nghỉ buổi này", await dialog("Báo nghỉ buổi học?"));
    await waitFor(() => expect(api.cancelSession).toHaveBeenLastCalledWith(1, false));
    expect(await within(await dialog()).findByText("Chưa xếp bù")).toBeInTheDocument();
  });

  it("refreshes attendance data as well as the schedule after clearing attendance", async () => {
    sessions = [{ ...math, record_count: 2 }];
    const { user, client } = renderPage();
    const cached = [keys.attendanceSession(1), keys.resource("attendance"), keys.schedules];
    for (const key of cached) client.setQueryData(key, []);
    await press(user, "Xóa điểm danh buổi này");
    await press(user, "Xóa điểm danh", await dialog("Xóa điểm danh buổi này?"));
    expect(await within(await dialog()).findByRole("button", { name: "Báo nghỉ" })).toBeInTheDocument();
    for (const key of cached) expect(client.getQueryState(key).isInvalidated).toBe(true);
  });

  it("asks again with the new count when attendance changed before clearing", async () => {
    sessions = [{ ...math, record_count: 2 }];
    const message = "Điểm danh của buổi này vừa thay đổi. Hãy tải lại rồi thử lại.";
    api.clearAttendance.mockImplementationOnce(refuse(message, { record_count: 3 }));
    const { user, notify } = renderPage();
    await press(user, "Xóa điểm danh buổi này");
    const question = await dialog("Xóa điểm danh buổi này?");
    await press(user, "Xóa điểm danh", question);
    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(notify).toHaveBeenLastCalledWith(message, "error");
    await press(user, "Xóa điểm danh buổi này");
    expect(await dialog("Xóa điểm danh buổi này?")).toHaveTextContent("3 lượt điểm danh");
    await press(user, "Xóa điểm danh", await dialog("Xóa điểm danh buổi này?"));
    await waitFor(() => expect(api.clearAttendance).toHaveBeenLastCalledWith(1, 3));
  });

  it("lets a teacher cancel an unmarked session", async () => {
    const { user } = renderPage(undefined, { role: "TEACHER" });
    await press(user, "Báo nghỉ");
    await press(user, "Báo nghỉ buổi này", await dialog("Báo nghỉ buổi học?"));
    expect(await within(await dialog()).findByText("Nghỉ · Cô Lan báo")).toBeInTheDocument();
    expect(api.cancelSession).toHaveBeenLastCalledWith(1, false);
  });

  it("keeps the question and its tick when the network fails", async () => {
    api.cancelSession.mockRejectedValueOnce(new Error("Không thể kết nối máy chủ."));
    const { user, notify } = renderPage();
    await press(user, "Báo nghỉ");
    const question = await dialog("Báo nghỉ buổi học?");
    await user.click(within(question).getByRole("checkbox"));
    await press(user, "Báo nghỉ buổi này", question);
    await waitFor(() => expect(notify).toHaveBeenLastCalledWith("Không thể kết nối máy chủ.", "error"));
    await waitFor(() => expect(within(question).getByRole("button", { name: "Báo nghỉ buổi này" })).toBeEnabled());
    expect(question).toBeInTheDocument();
    expect(within(question).getByRole("checkbox")).toBeChecked();

    await press(user, "Báo nghỉ buổi này", question);
    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(api.cancelSession).toHaveBeenLastCalledWith(1, true);
  });

  it("tells a teacher why a marked session cannot be cancelled", async () => {
    sessions = [{ ...math, record_count: 2 }];
    renderPage(undefined, { role: "TEACHER" });
    const opened = await dialog();
    expect(opened).toHaveTextContent(
      "Buổi đã có điểm danh nên không báo nghỉ được. Nếu điểm danh nhầm buổi, hãy nhờ quản lý xóa điểm danh.",
    );
    expect(within(opened).queryByRole("button", { name: "Báo nghỉ" })).not.toBeInTheDocument();
    expect(within(opened).queryByRole("button", { name: "Xóa điểm danh buổi này" })).not.toBeInTheDocument();
  });

  it("prefills the makeup form and stops moving the end time once it was edited", async () => {
    sessions = [off];
    const { user, notify, router } = renderPage(["/today", week]);
    await user.click(await screen.findByRole("button", { name: /Toán 9A/ }));
    await press(user, "Xếp buổi bù");
    const form = await dialog("Xếp buổi bù cho 24/12");
    const field = (name) => within(form).getByLabelText(name);
    const set = (name, value) => fireEvent.change(field(name), { target: { value } });
    expect(field("Lớp")).toHaveDisplayValue("Toán 9A");
    expect(within(form).queryByRole("option", { name: "Văn 9" })).not.toBeInTheDocument();
    expect(field("Địa điểm")).toHaveValue("Phòng 2");
    set("Bắt đầu", "2027-01-02T23:00");
    expect(field("Kết thúc")).toHaveValue("2027-01-03T00:30");
    set("Bắt đầu", "2027-01-02T17:30");
    expect(field("Kết thúc")).toHaveValue("2027-01-02T19:00");
    set("Kết thúc", "2027-01-02T20:00");
    set("Bắt đầu", "2027-01-02T18:00");
    expect(field("Kết thúc")).toHaveValue("2027-01-02T20:00");
    await press(user, "Lưu thay đổi", form);

    // Lịch chuyển tới tuần của buổi bù, không mở hộp thoại nào.
    await waitFor(() => expect(screen.getByRole("heading", { name: "28/12 – 03/01" })).toHaveFocus());
    expect(await screen.findByRole("button", { name: /Bù cho 24\/12/ })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(path(router)).toBe("/schedules?week=2026-12-28");
    expect(notify).toHaveBeenLastCalledWith("Đã xếp buổi bù.");
    expect(api.createResource).toHaveBeenCalledWith("schedules", {
      class_id: 3, starts_at: "2027-01-02T18:00:00", ends_at: "2027-01-02T20:00:00", location: "Phòng 2", notes: "", makeup_for: 1,
    });
    await act(() => router.navigate(-1));
    expect(path(router)).toBe(week);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("leaves no extra history entry when the makeup is in the same week", async () => {
    sessions = [off];
    const { user, router } = renderPage(["/today", week]);
    await user.click(await screen.findByRole("button", { name: /Toán 9A/ }));
    await press(user, "Xếp buổi bù");
    const form = await dialog("Xếp buổi bù cho 24/12");
    fireEvent.change(within(form).getByLabelText("Bắt đầu"), { target: { value: "2026-12-26T08:00" } });
    await press(user, "Lưu thay đổi", form);
    // Đường dẫn đổi trước khi trang render lại.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(path(router)).toBe(week);
    await act(() => router.navigate(-1));
    expect(await screen.findByText("Trang Hôm nay")).toBeInTheDocument();
  });

  it("shows only the makeup link once a makeup exists", async () => {
    sessions = [{ ...off, makeup: { id: 5, starts_at: makeup.starts_at } }, makeup];
    const { user, router } = renderPage(["/today", `${week}&class=3&session=1`]);
    const opened = await dialog();
    expect(within(opened).getAllByRole("button").map((button) => button.textContent)).toEqual(["Đóng"]);
    expect(opened).toHaveTextContent("Muốn hoàn tác hay xóa, hãy xóa buổi bù trước.");
    await user.click(within(opened).getByRole("link", { name: "Bù ngày 02/01 lúc 17:30" }));
    expect(path(router)).toBe("/schedules?week=2026-12-28&class=3&session=5");
    const other = await screen.findByText("Bù cho 24/12", { selector: "[role=dialog] *" });
    expect(other).toBeInTheDocument();
    await press(user, "Đóng");
    expect(path(router)).toBe("/schedules?week=2026-12-28&class=3");
  });

  it("warns about parents who were already told when undoing", async () => {
    sessions = [{ ...off, cancel_notified: true }];
    const { user } = renderPage();
    const warning = "Phụ huynh đã được báo nghỉ, hãy báo lại cho họ.";
    await press(user, "Hoàn tác báo nghỉ");
    const question = await dialog("Hoàn tác báo nghỉ?");
    expect(question).toHaveTextContent(warning);
    await press(user, "Hủy", question);
    expect(api.restoreSession).not.toHaveBeenCalled();
    await change(1, { cancel_notified: false });
    await press(user, "Không cần bù");
    await press(user, "Hoàn tác báo nghỉ");
    expect(await dialog("Hoàn tác báo nghỉ?")).not.toHaveTextContent(warning);
    await press(user, "Hoàn tác báo nghỉ", await dialog("Hoàn tác báo nghỉ?"));
    expect(await within(await dialog()).findByRole("link", { name: "Điểm danh" })).toBeInTheDocument();
    expect(api.restoreSession).toHaveBeenCalledWith(1);
  });

  it("asks a teacher to have the admin tell parents again when undoing", async () => {
    sessions = [{ ...off, cancel_notified: true }];
    const { user } = renderPage(undefined, { role: "TEACHER" });
    await press(user, "Hoàn tác báo nghỉ");
    const question = await dialog("Hoàn tác báo nghỉ?");
    expect(question).toHaveTextContent("Phụ huynh đã được báo nghỉ, hãy nhờ quản lý báo lại cho họ.");
    expect(question).not.toHaveTextContent("hãy báo lại cho họ");
  });

  it.each([
    ["a cancelled session parents were not told about", off, true],
    ["a cancelled session parents were told about", { ...off, cancel_notified: true }, false],
    ["a planned session", math, false],
  ])("says that parents were not told only when deleting %s", async (_name, session, warned) => {
    sessions = [session];
    const { user } = renderPage();
    await press(user, "Xóa");
    const question = await dialog("Xóa buổi học?");
    expect(question).toHaveTextContent("sẽ bị xóa và không thể khôi phục.");
    expect(question.textContent.includes("Phụ huynh chưa được báo nghỉ buổi này.")).toBe(warned);
  });

  it("says when the makeup was cancelled too, still linking to it", async () => {
    sessions = [{ ...off, makeup: { id: 5, starts_at: makeup.starts_at, cancelled: true } }, { ...makeup, cancelled: true }];
    const { user, router } = renderPage();
    const opened = await dialog();
    expect(screen.getByRole("button", { name: /Nghỉ · buổi bù 02\/01 cũng nghỉ/ })).toBeInTheDocument();
    await user.click(within(opened).getByRole("link", { name: "Buổi bù ngày 02/01 lúc 17:30 cũng nghỉ" }));
    expect(path(router)).toBe("/schedules?week=2026-12-28&session=5");
    expect(await within(await dialog()).findByRole("button", { name: "Xếp buổi bù" })).toBeInTheDocument();
  });

  it("refreshes the dialog after a conflict and shows the server message", async () => {
    const message = "Buổi học đã có điểm danh nên không báo nghỉ được. Quản lý cần xóa điểm danh của buổi này trước.";
    api.cancelSession.mockImplementation(refuse(message, { marked_count: 3, record_count: 3 }));
    const { user, notify } = renderPage();
    await press(user, "Báo nghỉ");
    const question = await dialog("Báo nghỉ buổi học?");
    await press(user, "Báo nghỉ buổi này", question);
    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(notify).toHaveBeenLastCalledWith(message, "error");
    expect(within(await dialog()).getByRole("button", { name: "Xóa điểm danh buổi này" })).toBeInTheDocument();
    expect(within(await dialog()).queryByRole("button", { name: "Báo nghỉ" })).not.toBeInTheDocument();
  });

  it("closes a makeup form that someone else made pointless", async () => {
    sessions = [off, makeup];
    api.createResource.mockImplementation(async (_resource, body) => refuse("Buổi nghỉ này đã có buổi bù.", { makeup: { id: 5, starts_at: makeup.starts_at } })(body.makeup_for));
    const { user, notify } = renderPage();
    await press(user, "Xếp buổi bù");
    const form = await dialog("Xếp buổi bù cho 24/12");
    fireEvent.change(within(form).getByLabelText("Bắt đầu"), { target: { value: "2027-01-02T17:30" } });
    await press(user, "Lưu thay đổi", form);
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(notify).toHaveBeenLastCalledWith("Buổi nghỉ này đã có buổi bù.", "error");
    expect(within(await dialog()).getByRole("link", { name: "Bù ngày 02/01 lúc 17:30" })).toBeInTheDocument();
  });

  it("closes an edit form when the session was cancelled meanwhile", async () => {
    api.updateResource.mockImplementation((_resource, id) => refuse("Buổi học đã báo nghỉ. Hãy hoàn tác báo nghỉ trước khi sửa.", off)(id));
    const { user } = renderPage();
    await press(user, "Sửa");
    const form = await dialog("Sửa buổi học");
    await press(user, "Lưu thay đổi", form);
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(await dialog()).toHaveTextContent("Nghỉ · Cô Lan báo");
  });

  it("edits a makeup session without sending it as a new makeup", async () => {
    sessions = [makeup];
    const { user } = renderPage(["/schedules?week=2026-12-28&session=5"]);
    await press(user, "Sửa");
    const form = await dialog("Sửa buổi học");
    expect(within(form).getByRole("option", { name: "Văn 9" })).toBeInTheDocument();
    await press(user, "Lưu thay đổi", form);
    await waitFor(() => expect(api.updateResource).toHaveBeenCalled());
    expect(api.updateResource.mock.lastCall[2]).not.toHaveProperty("makeup_for");
  });
});

describe("useSessionActions", () => {
  function Probe() {
    const actions = useSessionActions({ onDone: () => {} });
    return (
      <>
        <button type="button" onClick={() => actions.markNotified(off)}>Báo</button>
        <button type="button" onClick={() => actions.save({ class_id: 3 })}>Lưu</button>
      </>
    );
  }
  const button = (name) => screen.getByRole("button", { name });

  it("sends one request for clicks queued before a render, and accepts the next one after it settles", async () => {
    const request = deferred();
    api.markCancelNotified.mockReturnValueOnce(request.promise).mockResolvedValue({});
    const { notify } = renderPage([week], { page: <Probe /> });
    const before = api.markCancelNotified.mock.calls.length;
    const saves = api.createResource.mock.calls.length;
    await act(async () => {
      button("Báo").click();
      button("Báo").click();
      button("Lưu").click();
    });
    expect(api.markCancelNotified).toHaveBeenCalledTimes(before + 1);
    expect(api.createResource).toHaveBeenCalledTimes(saves);
    await act(async () => request.reject(new Error("Mất kết nối")));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Mất kết nối", "error"));
    await act(async () => button("Báo").click());
    expect(api.markCancelNotified).toHaveBeenCalledTimes(before + 2);
  });

  it("reports parents as told with an undo that still works after leaving the page", async () => {
    api.markCancelNotified.mockResolvedValue({});
    api.undoCancelNotified.mockRejectedValue(new Error("Mất kết nối"));
    const { notify, router } = renderPage([week], { page: <Probe /> });
    await act(async () => button("Báo").click());
    expect(api.markCancelNotified).toHaveBeenLastCalledWith(1);
    await waitFor(() => expect(notify).toHaveBeenCalled());
    const [text, kind, action] = notify.mock.lastCall;
    expect([text, kind, action.label]).toEqual(["Đã báo phụ huynh lớp Toán 9A nghỉ ngày 24/12.", "success", "Hoàn tác"]);
    await act(() => router.navigate("/today"));
    await act(async () => action.onClick());
    expect(api.undoCancelNotified).toHaveBeenCalledWith(1);
    expect(notify).toHaveBeenLastCalledWith("Mất kết nối", "error");
  });

  it("waits for the running action before undoing, and blocks others meanwhile", async () => {
    api.markCancelNotified.mockResolvedValueOnce({});
    const { notify } = renderPage([week], { page: <Probe /> });
    await act(async () => button("Báo").click());
    await waitFor(() => expect(notify).toHaveBeenCalled());
    const undo = notify.mock.lastCall[2].onClick;
    const undone = api.undoCancelNotified.mock.calls.length;
    const saves = api.createResource.mock.calls.length;

    const save = deferred();
    const undoing = deferred();
    api.createResource.mockReturnValueOnce(save.promise);
    api.undoCancelNotified.mockReturnValueOnce(undoing.promise);
    await act(async () => button("Lưu").click());
    await act(async () => undo());
    expect(api.undoCancelNotified).toHaveBeenCalledTimes(undone);

    await act(async () => save.resolve({}));
    await waitFor(() => expect(api.undoCancelNotified).toHaveBeenCalledTimes(undone + 1));
    await act(async () => button("Lưu").click());
    expect(api.createResource).toHaveBeenCalledTimes(saves + 1);
    await act(async () => undoing.resolve());
  });

  it("does not hold a request back until the network returns", async () => {
    api.markCancelNotified.mockResolvedValue({});
    renderPage([week], { page: <Probe /> });
    const before = api.markCancelNotified.mock.calls.length;
    onlineManager.setOnline(false);
    try {
      await act(async () => button("Báo").click());
      expect(api.markCancelNotified).toHaveBeenCalledTimes(before + 1);
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
