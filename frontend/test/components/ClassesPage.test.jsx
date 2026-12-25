import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassesPage from "../../src/features/classes/ClassesPage.jsx";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  assignClassTeachers: vi.fn(),
  createResource: vi.fn(),
  deleteResource: vi.fn(),
  importClass: vi.fn(),
  leaveEnrollment: vi.fn(),
  listResource: vi.fn(),
  listStudents: vi.fn(),
  setTeacherActive: vi.fn(),
  updateResource: vi.fn(),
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

describe("ClassesPage", () => {
  beforeEach(() => {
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
});
