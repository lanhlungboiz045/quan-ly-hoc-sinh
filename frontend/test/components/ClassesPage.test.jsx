import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassesPage from "../../src/features/classes/ClassesPage.jsx";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  addRosterStudent: vi.fn(),
  assignClassTeachers: vi.fn(),
  createResource: vi.fn(),
  deleteResource: vi.fn(),
  importClass: vi.fn(),
  leaveEnrollment: vi.fn(),
  listResource: vi.fn(),
  listRoster: vi.fn(),
  listStudents: vi.fn(),
  setTeacherActive: vi.fn(),
  updateResource: vi.fn(),
  updateStudent: vi.fn(),
}));

vi.mock("../../src/api.js", () => api);

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={{ user: { id: 1, role: "ADMIN" }, notify: vi.fn() }}>
        <MemoryRouter initialEntries={["/classes"]}>
          <Routes>
            <Route path="/classes" element={<ClassesPage />} />
            <Route path="/classes/:classId" element={<ClassesPage />} />
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
}

const rosterRow = (id, full_name, extra) => ({
  id, enrollment_id: id + 100, enrollment_status: "ACTIVE", highlight: "", full_name, call_name: "", gender: "Nam", ...extra,
});

async function openRoster() {
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("button", { name: "Xem chi tiết lớp Toán 8" }));
  const table = await screen.findByRole("table", { name: "Danh sách học sinh lớp Toán 8" });
  return { user, table };
}

async function editRoster() {
  const context = await openRoster();
  await context.user.click(screen.getByRole("button", { name: "Sửa danh sách" }));
  return context;
}

describe("ClassesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    api.updateResource.mockResolvedValue({});
    api.listResource.mockResolvedValue([
      {
        id: 8,
        name: "Toán 8",
        grade_level: 8,
        description: "Lớp củng cố kiến thức nền tảng.",
        monthly_fee_vnd: 750000,
        student_count: 1,
        teachers: [{ id: 3, display_name: "Cô Lan" }],
        is_active: 1,
      },
    ]);
    api.listStudents.mockResolvedValue([
      { id: 1, full_name: "Nguyễn An", contact_phone: "0900000001", status: "ACTIVE" },
      { id: 2, full_name: "Trần Bình", contact_phone: "0900000002", status: "INACTIVE" },
    ]);
  });

  it("keeps the class list concise and opens the full details and active roster", async () => {
    const user = userEvent.setup();
    renderPage();
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("columnheader", { name: /Lớp/ })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: /Khối/ })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: /Số học sinh/ })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: /Tình trạng/ })).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /Mô tả/ })).not.toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /Thao tác/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Gán giáo viên" })).not.toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Xem chi tiết lớp Toán 8" }));

    expect(await screen.findByRole("heading", { name: "Toán 8" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gán giáo viên" })).toBeInTheDocument();
    const classActions = screen.getByRole("group", { name: "Thao tác lớp học" });
    for (const button of within(classActions).getAllByRole("button")) {
      expect(button).toHaveClass("plain-button");
    }
    expect(screen.getByText("Lớp củng cố kiến thức nền tảng.")).toBeInTheDocument();
    expect(screen.getByText("Khối 8")).toBeInTheDocument();
    expect(screen.getByText("750.000 ₫")).toBeInTheDocument();
    expect(screen.getByText("Cô Lan")).toBeInTheDocument();
    expect(await screen.findByText("Nguyễn An")).toBeInTheDocument();
    expect(screen.getByText("Nghỉ từ 26/10/2026")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Trần Bình/ })).toHaveClass("is-yellow");
    expect(screen.getByText("2 học sinh")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Hiện học sinh đã nghỉ" }));
    expect(screen.queryByText("Trần Bình")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "← Danh sách lớp" }));
    expect(await screen.findByRole("table", { name: "Danh sách Lớp học" })).toBeInTheDocument();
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
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Xem chi tiết lớp Toán 8" }));
    await user.click(await screen.findByRole("button", { name: "Xếp học sinh" }));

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
