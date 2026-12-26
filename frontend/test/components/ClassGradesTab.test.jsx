import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassGradesTab from "../../src/features/classes/ClassGradesTab.jsx";
import ClassPage from "../../src/features/classes/ClassPage.jsx";
import { getToday } from "../../src/lib/clock.js";
import { createQueryClient } from "../../src/lib/queries.js";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  getClass: vi.fn(),
  getClassGrades: vi.fn(),
  saveClassAssessment: vi.fn(),
  deleteClassAssessment: vi.fn(),
}));
const excel = vi.hoisted(() => ({ exportTable: vi.fn() }));

vi.mock("../../src/api.js", () => api);
vi.mock("../../src/lib/excelFile.js", () => excel);

const cell = (id, score, note = "") => ({ grade_id: id, score, note });
const quiz = { title: "Bài 1", assessed_at: "2026-12-05", max_score: 10 };
const book = {
  assessments: [{ ...quiz, copy: 1 }, { ...quiz, copy: 2 }],
  students: [
    { student_id: 1, enrollment_id: 101, full_name: "Nguyễn An", left_on: null, cells: [cell(11, 8.5, "Tốt"), cell(12, 9)] },
    { student_id: 2, enrollment_id: 102, full_name: "Trần Bình", left_on: null, cells: [null, null] },
    { student_id: 3, enrollment_id: 103, full_name: "Võ Dũng", left_on: null, cells: [cell(14, 5), null] },
    { student_id: 4, enrollment_id: null, full_name: "Lê Chi", left_on: "2026-12-10", cells: [cell(13, 6), null] },
  ],
};
const classRow = { id: 8, name: "Toán 8", grade_level: 8, is_active: true, student_count: 3, teachers: [], next_session: null, attendance_session_id: 5 };

function renderTab() {
  const notify = vi.fn();
  const queryClient = createQueryClient();
  const router = createMemoryRouter(
    [
      { path: "/today", element: <p>Trang Hôm nay</p> },
      { path: "/attendance", element: <p>Trang điểm danh</p> },
      {
        path: "/classes/:classId",
        element: <ClassPage />,
        children: [
          { path: "attendance", element: <p>Thẻ Chuyên cần</p> },
          { path: "grades", element: <ClassGradesTab /> },
        ],
      },
    ],
    { initialEntries: ["/today", "/classes/8/grades"], initialIndex: 1 },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={{ user: { id: 2, role: "TEACHER" }, notify }}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { notify, router, queryClient, user: userEvent.setup() };
}

const score = (name) => screen.getByRole("textbox", { name: `Điểm của ${name}` });
const note = (name) => screen.getByRole("textbox", { name: `Ghi chú của ${name}` });
const button = (name) => screen.getByRole("button", { name });
const discardDialog = () => screen.queryByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
const editButtons = () => screen.findAllByRole("button", { name: "Sửa bài Bài 1 ngày 05/12/2026" });

async function openNew() {
  const context = renderTab();
  await context.user.click(await screen.findByRole("button", { name: "Thêm bài" }));
  return context;
}
async function openQuiz(column = 0) {
  const context = renderTab();
  await context.user.click((await editButtons())[column]);
  return context;
}
async function typeScore(user, name, text) {
  await user.clear(score(name));
  await user.type(score(name), text);
}
function closeTab() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
const conflict = () => Object.assign(new Error("Có người vừa sửa điểm bài này."), { status: 409 });

beforeEach(() => {
  vi.clearAllMocks();
  api.getClass.mockResolvedValue(classRow);
  api.getClassGrades.mockResolvedValue(book);
  api.saveClassAssessment.mockResolvedValue({ saved: 1, deleted: 0 });
  api.deleteClassAssessment.mockResolvedValue({ deleted: 4 });
});

describe("gradebook", () => {
  it("shows one column per assessment and a second column for a duplicate score", async () => {
    renderTab();
    const table = await screen.findByRole("table", { name: "Điểm của lớp" });

    const headers = within(table).getAllByRole("columnheader").map((header) => header.textContent);
    expect(headers).toEqual(["Học sinh", "Bài 105/12/2026 · thang 10Sửa", "Bài 105/12/2026 · thang 10 (lần 2)Sửa"]);
    const rows = within(table).getAllByRole("row").slice(1).map((row) => [...row.children].map((item) => item.textContent));
    expect(rows).toEqual([
      ["Nguyễn An", "8,5Tốt", "9"],
      ["Trần Bình", "–Chưa có điểm", "–Chưa có điểm"],
      ["Võ Dũng", "5", "–Chưa có điểm"],
      ["Lê ChiĐã nghỉ", "6", "–Chưa có điểm"],
    ]);
    expect(screen.getByRole("region", { name: "Bảng điểm" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("link", { name: "Điểm" })).toHaveAttribute("href", "/classes/8/grades");
  });

  it("says when the class has no assessment and locks the export", async () => {
    api.getClassGrades.mockResolvedValue({ assessments: [], students: [{ ...book.students[1], cells: [] }] });
    renderTab();

    expect(await screen.findByText("Lớp chưa có bài kiểm tra nào.")).toBeInTheDocument();
    expect(button("Xuất Excel")).toBeDisabled();
  });

  it("offers retry when the gradebook cannot be loaded", async () => {
    api.getClassGrades.mockRejectedValueOnce(new Error("lỗi"));
    const { user } = renderTab();

    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được bảng điểm.");
    await user.click(button("Thử lại"));
    expect(await screen.findByRole("table", { name: "Điểm của lớp" })).toBeInTheDocument();
  });

  it("exports the notes together with the scores", async () => {
    const { user, notify } = renderTab();
    await user.click(await screen.findByRole("button", { name: "Xuất Excel" }));

    const [config, rows, passedNotify] = excel.exportTable.mock.calls[0];
    expect(config.filename).toBe(`diem-Toán 8-${getToday()}.xlsx`);
    expect(passedNotify).toBe(notify);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({ full_name: "Nguyễn An", class_name: "Toán 8", ...quiz, score: 8.5, note: "Tốt" });
  });

  it("explains why no assessment can be added when nobody can receive a score", async () => {
    api.getClassGrades.mockResolvedValue({ ...book, students: [book.students[3]] });
    const { user } = renderTab();
    await user.click(await screen.findByRole("button", { name: "Thêm bài" }));

    expect(screen.getByRole("status")).toHaveTextContent("Lớp chưa có học sinh đang học nên chưa thêm bài được.");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});

describe("students with the same name", () => {
  const row = (id, full_name, date_of_birth, extra) =>
    ({ student_id: id, enrollment_id: id + 100, full_name, date_of_birth, left_on: null, cells: [cell(id + 10, id)], ...extra });

  it("tells them apart by birthday, or by code without one, in the table and the editor", async () => {
    api.getClassGrades.mockResolvedValue({
      assessments: [{ ...quiz, copy: 1 }],
      students: [
        row(1, "Nguyễn An", "2012-10-05"),
        row(2, "Nguyễn  An", ""),
        row(3, "Trần Bình", "2012-01-02"),
        row(4, "Nguyễn An", "2011-03-04", { enrollment_id: null, left_on: "2026-12-10" }),
      ],
    });
    const { user } = renderTab();
    const table = await screen.findByRole("table", { name: "Điểm của lớp" });
    const names = (element) => within(element).getAllByRole("rowheader").map((header) => header.textContent.replace(/\s+/g, " "));
    const expected = ["Nguyễn An05/10/2012", "Nguyễn AnMã 2", "Trần Bình", "Nguyễn An04/03/2011Đã nghỉ"];
    expect(names(table)).toEqual(expected);

    await user.click(button("Sửa bài Bài 1 ngày 05/12/2026"));
    expect(names(screen.getByRole("table", { name: "Nhập điểm cả lớp" }))).toEqual(expected);
    expect(score("Nguyễn An, 05/10/2012")).toHaveValue("1");
    expect(score("Nguyễn An, Mã 2")).toHaveValue("2");
    expect(note("Nguyễn An, 04/03/2011")).toBeInTheDocument();
    expect(score("Trần Bình")).toHaveValue("3");
  });

  it("adds the code when the birthdays are the same too", async () => {
    api.getClassGrades.mockResolvedValue({
      assessments: [{ ...quiz, copy: 1 }],
      students: [row(1, "Nguyễn An", "2012-10-05"), row(2, "Nguyễn An", "2012-10-05"), row(3, "Nguyễn An", "2012-10-06")],
    });
    const { user } = renderTab();
    await user.click(await screen.findByRole("button", { name: "Thêm bài" }));
    expect(score("Nguyễn An, 05/10/2012, Mã 1")).toBeInTheDocument();
    expect(score("Nguyễn An, 05/10/2012, Mã 2")).toBeInTheDocument();
    expect(score("Nguyễn An, 06/10/2012")).toBeInTheDocument();
  });
});

describe("entering scores", () => {
  it("a teacher adds an assessment for the whole class using Enter to move down", async () => {
    const { user, notify } = await openNew();
    const title = screen.getByRole("textbox", { name: "Tên bài" });
    expect(title).toHaveFocus();
    expect(screen.getByLabelText("Ngày")).toHaveValue(getToday());
    expect(screen.getByRole("textbox", { name: "Điểm tối đa" })).toHaveValue("10");
    expect(screen.queryByRole("textbox", { name: "Điểm của Lê Chi" })).not.toBeInTheDocument();

    await user.type(title, "Giữa kỳ{Enter}");
    await user.click(score("Nguyễn An"));
    await user.keyboard("8,5{Enter}7{Enter}");

    expect(score("Võ Dũng")).toHaveFocus();
    expect(api.saveClassAssessment).not.toHaveBeenCalled();
    await user.click(button("Lưu"));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Đã lưu điểm bài Giữa kỳ."));
    expect(api.saveClassAssessment).toHaveBeenCalledExactlyOnceWith(8, {
      original: null,
      assessment: { title: "Giữa kỳ", assessed_at: getToday(), max_score: 10 },
      entries: [
        { student_id: 1, grade_id: null, score: 8.5, note: "" },
        { student_id: 2, grade_id: null, score: 7, note: "" },
      ],
    });
    expect(await screen.findByRole("table", { name: "Điểm của lớp" })).toBeInTheDocument();
    expect(api.getClassGrades).toHaveBeenCalledTimes(2);
  });

  it("moves within a column with Enter and Shift+Enter, selects the text, and tabs through notes", async () => {
    const { user } = await openQuiz();
    await user.click(score("Trần Bình"));
    await user.keyboard("{Enter}");
    expect(score("Võ Dũng")).toHaveFocus();
    expect([score("Võ Dũng").selectionStart, score("Võ Dũng").selectionEnd]).toEqual([0, 1]);
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(score("Trần Bình")).toHaveFocus();
    await user.tab();
    expect(note("Trần Bình")).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(note("Võ Dũng")).toHaveFocus();
    await user.tab();
    expect(score("Lê Chi")).toHaveFocus();
  });

  it("leaves Enter to the Vietnamese input method while it is composing", async () => {
    const { user } = await openQuiz();
    await user.click(note("Trần Bình"));
    fireEvent.keyDown(note("Trần Bình"), { key: "Enter", isComposing: true });
    expect(note("Trần Bình")).toHaveFocus();
  });

  it.each([0, 1])("opens both scores of a duplicated assessment from column %i", async (column) => {
    const { user } = await openQuiz(column);
    expect(score("Nguyễn An")).toHaveValue("8,5");
    expect(score("Nguyễn An")).toHaveFocus();
    expect(score("Nguyễn An (lần 2)")).toHaveValue("9");
    expect(score("Lê Chi")).toHaveValue("6");
    expect(button("Lưu")).toBeDisabled();

    await typeScore(user, "Nguyễn An (lần 2)", "10");
    await user.click(button("Lưu"));
    expect(api.saveClassAssessment).toHaveBeenCalledWith(8, {
      original: quiz,
      assessment: quiz,
      entries: [{ student_id: 1, grade_id: 12, score: 10, note: "", previous: { score: 9, note: "" } }],
    });
  });

  it("saves nothing while one cell is wrong and focuses it", async () => {
    const { user } = await openNew();
    await user.type(screen.getByRole("textbox", { name: "Tên bài" }), "Giữa kỳ");
    await user.type(score("Nguyễn An"), "8");
    await user.type(score("Trần Bình"), "11");
    await user.click(button("Lưu"));

    expect(api.saveClassAssessment).not.toHaveBeenCalled();
    expect(score("Trần Bình")).toHaveAttribute("aria-invalid", "true");
    expect(score("Trần Bình")).toHaveAccessibleDescription("Điểm vượt quá điểm tối đa 10.");
    expect(score("Trần Bình")).toHaveFocus();
    expect(score("Nguyễn An")).not.toHaveAttribute("aria-invalid");
  });

  it("marks the cells the server rejected and keeps what was typed", async () => {
    api.saveClassAssessment.mockRejectedValue(
      Object.assign(new Error("Có 1 ô chưa đúng. Chưa lưu ô nào."), {
        status: 400,
        cells: [{ student_id: 2, grade_id: null, field: "score", message: "Học sinh không còn học lớp này." }],
      }),
    );
    const { user } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await user.click(button("Lưu"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Có 1 ô chưa đúng. Chưa lưu ô nào.");
    expect(score("Trần Bình")).toHaveValue("7");
    expect(score("Trần Bình")).toHaveAccessibleDescription("Học sinh không còn học lớp này.");
    expect(score("Trần Bình")).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Tải bản mới" })).not.toBeInTheDocument();
  });

  it("offers the new version when a rejected score is not on screen", async () => {
    api.saveClassAssessment.mockRejectedValue(
      Object.assign(new Error("Có 1 ô chưa đúng. Chưa lưu ô nào."), {
        status: 400,
        cells: [{ student_id: 99, grade_id: 990, field: "score", message: "Điểm vượt quá điểm tối đa 10." }],
      }),
    );
    const { user } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await user.click(button("Lưu"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Có ô sai không nằm trong bảng đang mở");
    expect(button("Tải bản mới")).toBeInTheDocument();
  });

  it.each([
    ["reports a conflict", conflict, "Có người vừa sửa điểm bài này."],
    ["cannot be reached", () => new Error("Không thể kết nối máy chủ."), "Không thể kết nối máy chủ."],
  ])("keeps the draft when the server %s", async (_case, failure, message) => {
    api.saveClassAssessment.mockRejectedValueOnce(failure());
    const { user, notify } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await user.type(note("Trần Bình"), "Cố gắng");
    await user.click(button("Lưu"));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(score("Trần Bình")).toHaveValue("7");
    expect(note("Trần Bình")).toHaveValue("Cố gắng");
    expect(button("Lưu")).toHaveFocus();
    expect(closeTab()).toBe(true);

    await user.click(button("Lưu"));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Đã lưu điểm bài Bài 1."));
    expect(api.saveClassAssessment.mock.calls[1]).toEqual(api.saveClassAssessment.mock.calls[0]);
  });

  it("keeps a new assessment to be renamed when the class already has the same one", async () => {
    const message = "Lớp đã có bài kiểm tra cùng tên, ngày và điểm tối đa.";
    api.saveClassAssessment.mockRejectedValueOnce(Object.assign(new Error(message), { status: 409 }));
    const { user, notify } = await openNew();
    await user.type(screen.getByRole("textbox", { name: "Tên bài" }), "Bài 1");
    await user.type(score("Nguyễn An"), "8");
    await user.click(button("Lưu"));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByRole("button", { name: "Tải bản mới" })).not.toBeInTheDocument();
    expect(score("Nguyễn An")).toHaveValue("8");
    await user.type(screen.getByRole("textbox", { name: "Tên bài" }), " lần 2");
    await user.click(button("Lưu"));
    await waitFor(() => expect(notify).toHaveBeenCalledWith("Đã lưu điểm bài Bài 1 lần 2."));
  });

  it("loads the new version after a conflict only once the typed scores are given up", async () => {
    api.saveClassAssessment.mockRejectedValueOnce(conflict());
    const { user } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await user.click(button("Lưu"));
    await user.click(await screen.findByRole("button", { name: "Tải bản mới" }));
    await user.click(within(discardDialog()).getByRole("button", { name: "Hủy" }));
    expect(score("Trần Bình")).toHaveValue("7");
    expect(api.getClassGrades).toHaveBeenCalledTimes(1);

    // Tải lỗi thì vẫn còn chữ đã gõ và nút để thử lại.
    api.getClassGrades.mockRejectedValueOnce(new Error("Không thể kết nối máy chủ."));
    await user.click(button("Tải bản mới"));
    await user.click(within(discardDialog()).getByRole("button", { name: "Bỏ thay đổi" }));
    expect(await screen.findByText("Không thể kết nối máy chủ.")).toBeInTheDocument();
    expect(score("Trần Bình")).toHaveValue("7");

    const students = book.students.map((item) => (item.student_id === 2 ? { ...item, cells: [cell(20, 4), null] } : item));
    api.getClassGrades.mockResolvedValue({ ...book, students });
    await user.click(button("Tải bản mới"));
    await user.click(within(discardDialog()).getByRole("button", { name: "Bỏ thay đổi" }));
    await waitFor(() => expect(score("Trần Bình")).toHaveValue("4"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(button("Lưu")).toBeDisabled();
  });

  it("keeps the draft and the loaded values when the gradebook and the class are refetched", async () => {
    const { user, queryClient } = await openQuiz();
    await typeScore(user, "Nguyễn An", "7");
    const students = book.students.map((item) => (item.student_id === 1 ? { ...item, cells: [cell(11, 3, "Khác"), cell(12, 9)] } : item));
    api.getClassGrades.mockResolvedValue({ ...book, students });
    api.getClass.mockResolvedValue({ ...classRow, name: "Toán 8A" });
    await act(() => queryClient.invalidateQueries({ queryKey: ["class"] }));
    expect(await screen.findByRole("heading", { name: "Toán 8A" })).toBeInTheDocument();
    api.getClassGrades.mockRejectedValue(new Error("lỗi"));
    api.getClass.mockRejectedValue(new Error("lỗi"));
    await act(() => queryClient.invalidateQueries({ queryKey: ["class"] }));

    expect(score("Nguyễn An")).toHaveValue("7");
    await user.click(button("Lưu"));
    expect(api.saveClassAssessment.mock.calls[0][1].entries).toEqual([
      { student_id: 1, grade_id: 11, score: 7, note: "Tốt", previous: { score: 8.5, note: "Tốt" } },
    ]);
  });

  it("locks the form and sends one request while saving", async () => {
    let finish;
    api.saveClassAssessment.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    const save = button("Lưu");
    act(() => {
      save.click();
      save.click();
    });

    expect(api.saveClassAssessment).toHaveBeenCalledTimes(1);
    expect(score("Trần Bình")).toBeDisabled();
    expect(button("Đang lưu…")).toBeDisabled();
    await act(async () => finish({ saved: 1, deleted: 0 }));
    expect(await screen.findByRole("table", { name: "Điểm của lớp" })).toBeInTheDocument();
    expect((await editButtons())[0]).toHaveFocus();
  });
});

describe("leaving the editor", () => {
  it("asks before leaving through another tab with unsaved scores, and stays when cancelled", async () => {
    const { user, router } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await user.click(screen.getByRole("link", { name: "Chuyên cần" }));

    expect(discardDialog()).toHaveTextContent("Rời trang này sẽ bỏ các thay đổi đó.");
    await user.click(within(discardDialog()).getByRole("button", { name: "Hủy" }));
    await waitFor(() => expect(discardDialog()).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe("/classes/8/grades");
    expect(score("Trần Bình")).toHaveValue("7");

    await user.click(screen.getByRole("link", { name: "Chuyên cần" }));
    await user.click(within(discardDialog()).getByRole("button", { name: "Bỏ thay đổi" }));
    expect(await screen.findByText("Thẻ Chuyên cần")).toBeInTheDocument();
  });

  it.each([
    ["Back", (_user, router) => act(() => router.navigate(-1)), "Trang Hôm nay"],
    ["the attendance button", (user) => user.click(screen.getByRole("link", { name: "Điểm danh" })), "Trang điểm danh"],
  ])("asks before leaving through %s", async (_case, leave, destination) => {
    const { user, router } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await leave(user, router);
    await waitFor(() => expect(discardDialog()).toBeInTheDocument());
    expect(score("Trần Bình")).toHaveValue("7");
    await user.click(within(discardDialog()).getByRole("button", { name: "Bỏ thay đổi" }));
    expect(await screen.findByText(destination)).toBeInTheDocument();
  });

  it("asks when Hủy would drop typed scores, and only then", async () => {
    const { user } = await openQuiz();
    expect(closeTab()).toBe(false);
    await user.click(button("Hủy"));
    expect(await screen.findByRole("table", { name: "Điểm của lớp" })).toBeInTheDocument();

    await user.click((await editButtons())[0]);
    await typeScore(user, "Trần Bình", "7");
    expect(closeTab()).toBe(true);
    await user.click(button("Hủy"));
    await user.click(within(discardDialog()).getByRole("button", { name: "Bỏ thay đổi" }));
    expect(await screen.findByRole("table", { name: "Điểm của lớp" })).toBeInTheDocument();
    expect(api.saveClassAssessment).not.toHaveBeenCalled();
  });

  it("does not ask when the editor is open but unchanged", async () => {
    const { user } = await openNew();
    await user.click(screen.getByRole("link", { name: "Chuyên cần" }));
    expect(await screen.findByText("Thẻ Chuyên cần")).toBeInTheDocument();
  });

  it("does not ask after a successful save", async () => {
    const { user } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await user.click(button("Lưu"));
    await screen.findByRole("table", { name: "Điểm của lớp" });

    expect(closeTab()).toBe(false);
    await user.click(screen.getByRole("link", { name: "Chuyên cần" }));
    expect(await screen.findByText("Thẻ Chuyên cần")).toBeInTheDocument();
  });

  it("continues to the chosen page when a save finishes while the question is open", async () => {
    let finish;
    api.saveClassAssessment.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await user.click(button("Lưu"));
    await user.click(screen.getByRole("link", { name: "Chuyên cần" }));
    expect(discardDialog()).toBeInTheDocument();
    await act(async () => finish({ saved: 1, deleted: 0 }));
    expect(await screen.findByText("Thẻ Chuyên cần")).toBeInTheDocument();
  });

  it("still reports a save that fails after the teacher has left", async () => {
    let fail;
    api.saveClassAssessment.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
    const { user, notify } = await openQuiz();
    await typeScore(user, "Trần Bình", "7");
    await user.click(button("Lưu"));
    await user.click(screen.getByRole("link", { name: "Chuyên cần" }));
    await user.click(within(discardDialog()).getByRole("button", { name: "Bỏ thay đổi" }));
    await screen.findByText("Thẻ Chuyên cần");
    await act(async () => fail(new Error("Không thể kết nối máy chủ.")));
    expect(notify).toHaveBeenCalledWith("Chưa lưu điểm bài Bài 1. Không thể kết nối máy chủ.", "error");
  });
});

describe("deleting an assessment", () => {
  it("deletes an assessment only after confirming the number of scores", async () => {
    const { user, notify } = await openQuiz();
    await user.click(button("Xóa bài"));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Xóa bài “Bài 1” và 4 điểm của lớp? Không thể khôi phục.");
    await user.click(within(dialog).getByRole("button", { name: "Hủy" }));
    expect(api.deleteClassAssessment).not.toHaveBeenCalled();

    await user.click(button("Xóa bài"));
    api.getClassGrades.mockResolvedValue({ assessments: [], students: [] });
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa bài" }));
    expect(await screen.findByText("Lớp chưa có bài kiểm tra nào.")).toBeInTheDocument();
    expect(api.deleteClassAssessment).toHaveBeenCalledExactlyOnceWith(8, quiz, 4);
    expect(notify).toHaveBeenCalledWith("Đã xóa bài Bài 1.");
  });

  it("offers the new version when someone added a score the teacher has not seen", async () => {
    api.deleteClassAssessment.mockRejectedValueOnce(conflict());
    const { user } = await openQuiz();
    await user.click(button("Xóa bài"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa bài" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Có người vừa sửa điểm bài này.");

    const students = book.students.map((item) => (item.student_id === 2 ? { ...item, cells: [cell(20, 4), null] } : item));
    api.getClassGrades.mockResolvedValue({ ...book, students });
    await user.click(button("Tải bản mới"));
    await waitFor(() => expect(score("Trần Bình")).toHaveValue("4"));
    await user.click(button("Xóa bài"));
    expect(screen.getByRole("dialog")).toHaveTextContent("và 5 điểm của lớp?");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa bài" }));
    await waitFor(() => expect(api.deleteClassAssessment).toHaveBeenLastCalledWith(8, quiz, 5));
  });

  it("does not offer deletion for a new assessment", async () => {
    await openNew();
    expect(screen.queryByRole("button", { name: "Xóa bài" })).not.toBeInTheDocument();
  });
});
