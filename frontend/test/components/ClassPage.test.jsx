import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassPage from "../../src/features/classes/ClassPage.jsx";
import ClassStudentsTab from "../../src/features/classes/ClassStudentsTab.jsx";
import { createQueryClient, keys } from "../../src/lib/queries.js";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  addRosterStudent: vi.fn(),
  assignClassTeachers: vi.fn(),
  createResource: vi.fn(),
  deleteResource: vi.fn(),
  getClass: vi.fn(),
  leaveEnrollment: vi.fn(),
  listResource: vi.fn(),
  listRoster: vi.fn(),
  listStudents: vi.fn(),
  setTeacherActive: vi.fn(),
  updateResource: vi.fn(),
  updateStudent: vi.fn(),
}));

vi.mock("../../src/api.js", () => api);

const notify = vi.fn();

function renderPage(role = "ADMIN") {
  // Dùng đúng cấu hình cache của app: dữ liệu còn mới 30 giây nên chỉ được tải lại khi bị invalidate.
  const client = createQueryClient();
  const router = createMemoryRouter(
    [
      { path: "/classes", element: <p>Trang danh sách lớp</p> },
      { path: "/classes/:classId", element: <ClassPage />, children: [{ index: true, element: <ClassStudentsTab /> }] },
    ],
    { initialEntries: ["/classes/8"] },
  );
  const view = render(
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={{ user: { id: 1, role }, notify }}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { ...view, client, router };
}

const rosterRow = (id, full_name, extra) => ({
  id, enrollment_id: id + 100, enrollment_status: "ACTIVE", highlight: "", full_name, call_name: "", gender: "Nam", ...extra,
});

const findMenuButton = () => screen.findByRole("button", { name: "Thêm thao tác lớp học" });

async function chooseAction(user, name) {
  await user.click(await findMenuButton());
  await user.click(within(screen.getByRole("group", { name: "Thao tác lớp học" })).getByRole("button", { name }));
}

async function openRoster() {
  const user = userEvent.setup();
  renderPage();
  const table = await screen.findByRole("table", { name: "Danh sách học sinh lớp Toán 8" });
  return { user, table };
}

async function editRoster() {
  const context = await openRoster();
  await context.user.click(screen.getByRole("button", { name: "Sửa danh sách" }));
  return context;
}

describe("ClassPage", () => {
  let classRow;

  beforeEach(() => {
    vi.clearAllMocks();
    classRow = {
      id: 8,
      name: "Toán 8",
      grade_level: 8,
      description: "Lớp củng cố kiến thức nền tảng.",
      is_active: true,
      student_count: 2,
      teachers: [{ id: 3, display_name: "Cô Lan" }],
      next_session: { id: 40, starts_at: "2026-12-29T17:30:00", ends_at: "2026-12-29T19:00:00", location: "Phòng 1" },
      attendance_session_id: 31,
      monthly_fee_vnd: 750000,
      tuition: { month: "2026-12", students_owing: 3, has_invoices: true },
    };
    api.getClass.mockImplementation(async () => classRow);
    let roster = [
      rosterRow(1, "Nguyễn An", { date_of_birth: "2012-10-05", contact_phone: "0900000001" }),
      rosterRow(2, "Trần Bình", { enrollment_status: "INACTIVE", left_on: "2026-10-26", highlight: "YELLOW" }),
      rosterRow(3, "Lê Cường"),
    ];
    api.listRoster.mockImplementation(async () => roster);
    api.updateStudent.mockImplementation(async (id, patch) => {
      roster = roster.map((row) => (row.id === id ? { ...row, ...patch } : row));
      return roster.find((row) => row.id === id);
    });
    api.updateResource.mockImplementation(async (resource, _id, payload) => {
      if (resource === "classes") classRow = { ...classRow, name: payload.name, is_active: payload.is_active };
      return {};
    });
    api.createResource.mockResolvedValue({});
    api.listStudents.mockResolvedValue([]);
  });

  it("shows the class header, next session and attendance link", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Toán 8", level: 2 })).toBeInTheDocument();
    expect(api.getClass).toHaveBeenCalledWith("8");
    expect(screen.getByText("Khối 8 · 2 em · GV: Cô Lan")).toBeInTheDocument();
    expect(screen.getByText("Lớp củng cố kiến thức nền tảng.")).toBeInTheDocument();
    expect(screen.getByText("Buổi tới: Thứ Ba 29/12 17:30, Phòng 1")).toBeInTheDocument();
    expect(screen.getByText("3 em còn nợ học phí tháng 12")).toBeInTheDocument();
    expect(screen.queryByText("Đã khóa")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Điểm danh" })).toHaveAttribute("href", "/attendance?session=31");
    const tabs = screen.getByRole("navigation", { name: "Các thẻ của lớp" });
    expect(within(tabs).getByRole("link", { name: "Học sinh" })).toHaveAttribute("aria-current", "page");
  });

  it("shows no attendance link when the class never had a session", async () => {
    classRow = { ...classRow, next_session: null, attendance_session_id: null, teachers: [], tuition: { month: "2026-12", students_owing: 0, has_invoices: true } };
    renderPage();
    expect(await screen.findByText("Chưa xếp buổi tới")).toBeInTheDocument();
    expect(screen.getByText("Khối 8 · 2 em · Chưa gán giáo viên")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Điểm danh" })).not.toBeInTheDocument();
    expect(screen.queryByText(/còn nợ/)).not.toBeInTheDocument();
  });

  it("shows the roster with withdrawn students and goes back to the class list", async () => {
    const { user, table } = await openRoster();
    expect(within(table).getByText("Nguyễn An")).toBeInTheDocument();
    expect(within(table).getByText("Nghỉ từ 26/10/2026")).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: /Trần Bình/ })).toHaveClass("is-yellow");
    expect(screen.getByText(/2 em đang học, 1 em đã nghỉ/)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Hiện học sinh đã nghỉ" }));
    expect(screen.queryByText("Trần Bình")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "← Danh sách lớp" }));
    expect(await screen.findByText("Trang danh sách lớp")).toBeInTheDocument();
  });

  it("scrolls the open tab into view because the tab bar scrolls sideways on a phone", async () => {
    const scrolled = [];
    // jsdom không có scrollIntoView.
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this.textContent);
    };
    try {
      renderPage();
      await screen.findByRole("navigation", { name: "Các thẻ của lớp" });
      expect(scrolled).toEqual(["Học sinh"]);
    } finally {
      delete Element.prototype.scrollIntoView;
    }
  });

  it("returns to the class with browser Back after leaving through the back button", async () => {
    const user = userEvent.setup();
    const { router } = renderPage();
    await user.click(await screen.findByRole("button", { name: "← Danh sách lớp" }));
    await screen.findByText("Trang danh sách lớp");
    await act(() => router.navigate(-1));
    expect(await screen.findByRole("heading", { name: "Toán 8" })).toBeInTheDocument();
  });

  // print.css chỉ chừa lại hai khối này, và chỉ khi chúng là con trực tiếp của <section>.
  it("keeps the heading and the roster as direct children of the section for printing", async () => {
    const { user } = await openRoster();
    await user.click(screen.getByRole("button", { name: "In danh sách lớp" }));
    expect(document.body.dataset.printTarget).toBe("class-roster");
    const heading = document.querySelector("section > .class-detail-heading");
    const content = document.querySelector("section > .class-detail-content");
    expect(heading.parentElement).toBe(content.parentElement);
    expect(within(heading).getByRole("heading", { name: "Toán 8" })).toBeInTheDocument();
    expect(within(heading).getByText(/GV: Cô Lan/).closest(".class-detail-note, .class-detail-actions")).toBeNull();
    for (const text of [/^Buổi tới/, /còn nợ học phí/, "Lớp củng cố kiến thức nền tảng."]) {
      expect(within(heading).getByText(text).closest(".class-detail-note")).not.toBeNull();
    }
  });

  it("lets a teacher view and export the roster without edit, action menu or money", async () => {
    const { monthly_fee_vnd: _fee, tuition: _tuition, ...forTeacher } = classRow;
    classRow = forTeacher;
    renderPage("TEACHER");
    expect(await screen.findByRole("table", { name: "Danh sách học sinh lớp Toán 8" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xuất Excel" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "In danh sách lớp" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Điểm danh" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sửa danh sách" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Thêm/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/học phí/i)).not.toBeInTheDocument();
  });

  it.each([{ students_owing: 3, has_invoices: true }, { students_owing: 0, has_invoices: false }])(
    "does not show a teacher tuition the server sent by mistake: %o",
    async (tuition) => {
      classRow = { ...classRow, tuition: { month: "2026-12", ...tuition } };
      renderPage("TEACHER");
      expect(await screen.findByRole("heading", { name: "Toán 8", level: 2 })).toBeInTheDocument();
      expect(screen.queryByText(/học phí/i)).not.toBeInTheDocument();
    },
  );

  it("does not tell a teacher to add students to an empty class", async () => {
    api.listRoster.mockResolvedValue([]);
    renderPage("TEACHER");
    expect(await screen.findByText("Lớp chưa có học sinh đang học.")).toBeInTheDocument();
    expect(screen.queryByText(/thêm học sinh/i)).not.toBeInTheDocument();
  });

  it("explains when a teacher opens a class they are not assigned to", async () => {
    api.getClass.mockRejectedValue(Object.assign(new Error("Không có quyền."), { status: 403 }));
    const user = userEvent.setup();
    renderPage("TEACHER");
    expect(await screen.findByText("Bạn không được phân công lớp này.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quay lại danh sách lớp" }));
    expect(await screen.findByText("Trang danh sách lớp")).toBeInTheDocument();
  });

  it("hides the class once the teacher loses it while the page is open", async () => {
    const { client } = renderPage("TEACHER");
    await screen.findByRole("table");
    api.getClass.mockRejectedValue(Object.assign(new Error("Không có quyền."), { status: 403 }));
    await act(() => client.invalidateQueries({ queryKey: keys.classPart(8, "detail") }));
    expect(await screen.findByText("Bạn không được phân công lớp này.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("offers retry when loading fails and says when the class does not exist", async () => {
    api.getClass.mockRejectedValueOnce(new Error("Không thể kết nối máy chủ."));
    const user = userEvent.setup();
    const { unmount } = renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được thông tin lớp.");
    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("heading", { name: "Toán 8" })).toBeInTheDocument();
    unmount();

    api.getClass.mockRejectedValue(Object.assign(new Error("Không tìm thấy."), { status: 404 }));
    renderPage();
    expect(await screen.findByText("Không tìm thấy lớp học.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quay lại danh sách lớp" })).toBeInTheDocument();
  });

  it("opens the action menu by keyboard and closes it with Escape, returning focus", async () => {
    const user = userEvent.setup();
    renderPage();
    const trigger = await findMenuButton();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("group", { name: "Thao tác lớp học" });
    expect(within(menu).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Sửa lớp", "Gán giáo viên", "Xếp học sinh", "Rút học sinh", "Khóa lớp",
    ]);
    await user.tab();
    expect(within(menu).getByRole("button", { name: "Sửa lớp" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(menu).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("closes the action menu on an outside click", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await findMenuButton());
    await user.click(screen.getByRole("heading", { name: "Toán 8" }));
    expect(screen.queryByRole("group", { name: "Thao tác lớp học" })).not.toBeInTheDocument();
  });

  it("closes the action menu when keyboard focus moves outside it", async () => {
    const user = userEvent.setup();
    renderPage();
    const trigger = await findMenuButton();
    await user.click(trigger);
    const menu = screen.getByRole("group", { name: "Thao tác lớp học" });
    for (const item of within(menu).getAllByRole("button")) {
      await user.tab();
      expect(item).toHaveFocus();
    }
    // Đi ngược về nút mở vẫn ở trong menu.
    await user.tab({ shift: true });
    expect(menu).toBeInTheDocument();
    await user.tab();
    await user.tab();
    expect(menu).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).not.toHaveFocus();
  });

  // Safari không đưa tiêu điểm vào nút khi bấm chuột: tiêu điểm nhảy ra <main tabindex="-1"> ngay lúc nhấn xuống.
  it("keeps a mouse click on an item when the press moves focus out of the menu", async () => {
    const user = userEvent.setup();
    renderPage();
    const trigger = await findMenuButton();
    trigger.focus();
    await user.keyboard("{Enter}");
    const item = screen.getByRole("button", { name: "Sửa lớp" });
    const outside = screen.getByRole("button", { name: "← Danh sách lớp" });

    fireEvent.pointerDown(item);
    act(() => outside.focus());
    expect(item).toBeInTheDocument();
    fireEvent.pointerUp(item);
    fireEvent.click(item);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Sửa");
  });

  it.each([
    ["is released outside", "pointerUp"],
    ["is cancelled by a scroll", "pointerCancel"],
  ])("closes on blur again after a press that %s", async (_case, release) => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await findMenuButton());
    fireEvent.pointerDown(screen.getByRole("button", { name: "Sửa lớp" }));
    fireEvent[release](document.body);

    act(() => screen.getByRole("button", { name: "Sửa lớp" }).focus());
    act(() => screen.getByRole("button", { name: "← Danh sách lớp" }).focus());
    expect(screen.queryByRole("group", { name: "Thao tác lớp học" })).not.toBeInTheDocument();
  });

  it.each([
    ["Gán giáo viên", "listResource", "Gán cho Toán 8"],
    ["Xếp học sinh", "listStudents", "Xếp vào Toán 8"],
    ["Rút học sinh", "listResource", "Rút khỏi Toán 8"],
  ])("shows that %s is loading and blocks a second choice", async (name, call, title) => {
    let resolve;
    api[call].mockImplementation(() => new Promise((done) => (resolve = done)));
    const user = userEvent.setup();
    renderPage();
    await chooseAction(user, name);

    expect(screen.getByText("Đang mở…", { selector: "[role=status]" })).toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "Đang mở… thao tác lớp học" });
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    for (const item of within(screen.getByRole("group", { name: "Thao tác lớp học" })).getAllByRole("button")) {
      expect(item).toBeDisabled();
    }
    await user.keyboard("{Escape}");

    await act(async () => resolve([{ id: 101, full_name: "Nguyễn An", status: "ACTIVE" }]));
    expect(await screen.findByRole("dialog", { name: title })).toBeInTheDocument();
    expect(screen.queryByText("Đang mở…")).not.toBeInTheDocument();
    expect(trigger).toHaveAccessibleName("Thêm thao tác lớp học");
  });

  it("keeps the class on screen and offers retry when a background refresh fails", async () => {
    const user = userEvent.setup();
    const { client } = renderPage();
    await screen.findByRole("table");
    api.getClass.mockRejectedValueOnce(new Error("Không thể kết nối máy chủ."));
    await act(() => client.invalidateQueries({ queryKey: keys.classPart(8, "detail") }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Không cập nhật được thông tin lớp.");
    expect(screen.getByRole("heading", { name: "Toán 8" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("locks and unlocks the class with a boolean", async () => {
    const user = userEvent.setup();
    renderPage();
    await chooseAction(user, "Khóa lớp");
    expect(api.updateResource).toHaveBeenCalledWith("classes", 8, expect.objectContaining({ is_active: false, monthly_fee_vnd: 750000 }));
    expect(await screen.findByText("Đã khóa")).toBeInTheDocument();

    await chooseAction(user, "Mở lớp");
    expect(api.updateResource).toHaveBeenLastCalledWith("classes", 8, expect.objectContaining({ is_active: true }));
    await waitFor(() => expect(screen.queryByText("Đã khóa")).not.toBeInTheDocument());
  });

  it("edits the class and returns focus to the menu button", async () => {
    const user = userEvent.setup();
    const { client } = renderPage();
    client.setQueryData(keys.resource("classes"), [{ id: 8, name: "Toán 8" }]);
    await chooseAction(user, "Sửa lớp");
    const name = await screen.findByRole("textbox", { name: "Tên lớp" });
    await user.clear(name);
    await user.type(name, "Toán 8 nâng cao");
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await screen.findByRole("heading", { name: "Toán 8 nâng cao" })).toBeInTheDocument();
    expect(await findMenuButton()).toHaveFocus();
    expect(client.getQueryState(keys.resource("classes")).isInvalidated).toBe(true);
    // Trang lớp không cần tải cả danh sách lớp chỉ để mở menu.
    expect(api.listResource).not.toHaveBeenCalled();
  });

  it("assigns teachers and shows them in the header", async () => {
    api.listResource.mockResolvedValue([
      { id: 3, display_name: "Cô Lan", is_active: 1 },
      { id: 4, display_name: "Thầy Minh", is_active: 1 },
    ]);
    api.assignClassTeachers.mockImplementation(async () => {
      classRow = { ...classRow, teachers: [...classRow.teachers, { id: 4, display_name: "Thầy Minh" }] };
    });
    const user = userEvent.setup();
    renderPage();
    await chooseAction(user, "Gán giáo viên");
    const dialog = await screen.findByRole("dialog", { name: "Gán cho Toán 8" });
    expect(within(dialog).getByRole("checkbox", { name: "Cô Lan" })).toBeChecked();
    await user.click(within(dialog).getByRole("checkbox", { name: "Thầy Minh" }));
    await user.click(within(dialog).getByRole("button", { name: "Lưu phân công" }));
    expect(api.assignClassTeachers).toHaveBeenCalledWith(8, [3, 4]);
    expect(await screen.findByText("Khối 8 · 2 em · GV: Cô Lan, Thầy Minh")).toBeInTheDocument();
  });

  it("withdraws a student and refreshes the header, the roster and the class list", async () => {
    api.listResource.mockResolvedValue([
      { id: 101, full_name: "Nguyễn An", status: "ACTIVE" },
      { id: 102, full_name: "Trần Bình", status: "INACTIVE" },
    ]);
    api.leaveEnrollment.mockImplementation(async () => {
      classRow = { ...classRow, student_count: 1 };
      api.listRoster.mockResolvedValue([rosterRow(3, "Lê Cường")]);
    });
    const user = userEvent.setup();
    const { client } = renderPage();
    client.setQueryData(keys.resource("classes"), [{ id: 8, student_count: 2 }]);
    await screen.findByText("Nguyễn An");
    await chooseAction(user, "Rút học sinh");
    const dialog = await screen.findByRole("dialog", { name: "Rút khỏi Toán 8" });
    expect(within(dialog).queryByRole("option", { name: "Trần Bình" })).not.toBeInTheDocument();
    await user.selectOptions(within(dialog).getByRole("combobox"), "101");
    await user.click(within(dialog).getByRole("button", { name: "Rút khỏi lớp" }));
    expect(api.leaveEnrollment).toHaveBeenCalledWith(101, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(await screen.findByText("Khối 8 · 1 em · GV: Cô Lan")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Nguyễn An")).not.toBeInTheDocument());
    expect(client.getQueryState(keys.resource("classes")).isInvalidated).toBe(true);
  });

  it("allows selecting multiple active students from the matching grade who are not already enrolled", async () => {
    api.listStudents.mockResolvedValue([
      {
        id: 1,
        full_name: "Nguyễn An",
        contact_phone: "0900000001",
        status: "ACTIVE",
        grade_level: 8,
        classes: [{ id: 8, name: "Toán 8" }],
      },
      { id: 2, full_name: "Trần Bình", contact_phone: "0900000002", status: "ACTIVE", grade_level: 8, classes: [] },
      { id: 3, full_name: "Lê Châu", contact_phone: "0900000003", status: "INACTIVE", grade_level: 8, classes: [] },
      { id: 4, full_name: "Phạm Đức", contact_phone: "0900000004", status: "ACTIVE", grade_level: 8, classes: [] },
      { id: 5, full_name: "Võ Gia Hân", contact_phone: "0900000005", status: "ACTIVE", grade_level: 7, classes: [] },
    ]);
    api.createResource.mockImplementation(async () => {
      classRow = { ...classRow, student_count: 4 };
    });
    const user = userEvent.setup();
    renderPage();
    await chooseAction(user, "Xếp học sinh");

    const dialog = await screen.findByRole("dialog", { name: "Xếp vào Toán 8" });
    expect(within(dialog).getByRole("checkbox", { name: /Trần Bình/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("checkbox", { name: /Phạm Đức/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("checkbox", { name: /Nguyễn An/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("checkbox", { name: /Lê Châu/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("checkbox", { name: /Võ Gia Hân/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Xếp học sinh" })).toBeDisabled();

    await user.click(within(dialog).getByRole("checkbox", { name: /Trần Bình/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /Phạm Đức/ }));
    await user.click(within(dialog).getByRole("button", { name: "Xếp 2 học sinh" }));
    expect(api.createResource).toHaveBeenCalledWith(
      "enrollments",
      expect.objectContaining({ class_id: 8, student_ids: [2, 4] }),
    );
    expect(await screen.findByText("Khối 8 · 4 em · GV: Cô Lan")).toBeInTheDocument();
  });

  it("keeps the roster read-only until editing is turned on, and locks it again", async () => {
    const { user, table } = await openRoster();
    const expectLocked = () => {
      expect(within(table).queryByRole("button", { name: /^Sửa/ })).not.toBeInTheDocument();
      expect(within(table).queryByRole("combobox")).not.toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    };
    expectLocked();
    await user.click(within(table).getByText("Nguyễn An"));
    expectLocked();

    await user.click(screen.getByRole("button", { name: "Sửa danh sách" }));
    await user.click(within(table).getByRole("button", { name: /Sửa Lớp của Nguyễn An/ }));
    await user.keyboard("abc{Enter}");
    expect(within(table).getByRole("textbox", { name: "Lớp của Nguyễn An" })).toHaveAccessibleDescription(/9A2/);
    expect(api.updateStudent).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Xong" }));
    expectLocked();
    await user.click(screen.getByRole("button", { name: "Sửa danh sách" }));
    expect(within(table).queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("edits roster cells in place and moves down like a spreadsheet", async () => {
    const { user, table } = await editRoster();
    await user.click(within(table).getByRole("button", { name: /Sửa Ngày sinh của Nguyễn An/ }));
    const input = within(table).getByRole("textbox", { name: "Ngày sinh của Nguyễn An" });
    expect(input).toHaveValue("05/10/2012");
    await user.clear(input);
    await user.type(input, "6/3/2012{Enter}");

    expect(api.updateStudent).toHaveBeenCalledWith(1, { date_of_birth: "2012-03-06" });
    expect(await within(table).findByText("06/03/2012")).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: /Sửa Ngày sinh của Trần Bình/ })).toHaveFocus();

    await user.keyboard("x{Escape}");
    expect(within(table).getByRole("button", { name: /Sửa Ngày sinh của Trần Bình: trống/ })).toHaveFocus();
    expect(api.updateStudent).toHaveBeenCalledTimes(1);
  });

  it("keeps the editor open for an invalid date and restores a cell the server rejects", async () => {
    const { user, table } = await editRoster();
    await user.click(within(table).getByRole("button", { name: /Sửa Ngày sinh của Lê Cường/ }));
    await user.keyboard("31/2/2012{Enter}");
    expect(within(table).getByRole("textbox", { name: "Ngày sinh của Lê Cường" })).toHaveAttribute("aria-invalid", "true");
    expect(api.updateStudent).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");

    api.updateStudent.mockRejectedValueOnce(new Error("Mất kết nối."));
    await user.click(within(table).getByRole("button", { name: /Sửa Ghi chú của Lê Cường/ }));
    await user.keyboard("Học 3 buổi{Enter}");
    expect(await within(table).findByRole("button", { name: /Sửa Ghi chú của Lê Cường: trống/ })).toBeInTheDocument();
  });

  it("colours a row and adds a student, asking before duplicating a profile", async () => {
    const { user, table } = await editRoster();
    await user.selectOptions(within(table).getByRole("combobox", { name: "Tô màu dòng của Lê Cường" }), "GREEN");
    expect(api.updateResource).toHaveBeenCalledWith("enrollments", 103, { highlight: "GREEN" });

    api.addRosterStudent.mockRejectedValueOnce(Object.assign(new Error("Trùng"), { status: 409 }));
    api.addRosterStudent.mockResolvedValueOnce({ id: 9, full_name: "Vũ Dung" });
    await user.type(screen.getByRole("textbox", { name: "Họ và tên học sinh mới" }), " Vũ  Dung {Enter}");
    await user.click(await screen.findByRole("button", { name: "Tạo hồ sơ mới" }));
    expect(api.addRosterStudent.mock.calls).toEqual([
      [8, { full_name: "Vũ Dung", call_name: "Dung" }],
      [8, { full_name: "Vũ Dung", call_name: "Dung", allow_duplicate: true }],
    ]);
  });
});
