import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StudentsPage from "../../src/features/students/StudentsPage.jsx";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  assignClassTeachers: vi.fn(),
  createResource: vi.fn(),
  createStudent: vi.fn(),
  importClass: vi.fn(),
  leaveEnrollment: vi.fn(),
  listResource: vi.fn(),
  listStudents: vi.fn(),
}));

vi.mock("../../src/api.js", () => api);

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={{ user: { id: 1, role: "ADMIN" }, notify: vi.fn() }}>
        <MemoryRouter initialEntries={["/students"]}>
          <StudentsPage />
        </MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
}

describe("StudentsPage", () => {
  beforeEach(() => {
    api.listStudents.mockResolvedValue([
      {
        id: 1,
        full_name: "Nguyễn An",
        grade_level: 8,
        contact_phone: "0900000001",
        date_of_birth: "2012-03-04",
        classes: [],
        status: "ACTIVE",
      },
      {
        id: 2,
        full_name: "Trần Bình",
        grade_level: 7,
        contact_phone: "0900000002",
        date_of_birth: "2011-06-07",
        classes: [],
        status: "INACTIVE",
      },
    ]);
  });

  it("filters students by status and keeps the requested column order", async () => {
    renderPage();
    const table = await screen.findByRole("table", { name: "Danh sách Danh sách học sinh" });
    const headers = within(table).getAllByRole("columnheader").map((header) => header.textContent);
    expect(headers).toEqual(["Họ tên", "Khối", "Điện thoại", "Ngày sinh", "Lớp đang học", "Tình trạng", "Thao tác"]);
    expect(within(table).getByText("Nguyễn An")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Lọc theo trạng thái" }), {
      target: { value: "INACTIVE" },
    });

    expect(within(table).getByText("Trần Bình")).toBeInTheDocument();
    expect(within(table).queryByText("Nguyễn An")).not.toBeInTheDocument();
  });
});
