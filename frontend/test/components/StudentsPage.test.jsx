import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

  it("shows an error under each wrong field and only saves once they are fixed", async () => {
    api.createResource.mockResolvedValue({ id: 3 });
    renderPage();
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Thêm học sinh" }));
    const dialog = screen.getByRole("dialog");
    const field = (name) => within(dialog).getByLabelText(name);
    expect(within(dialog).queryByText(/bắt buộc/)).not.toBeInTheDocument();

    fireEvent.change(field("Điện thoại liên hệ"), { target: { value: "0901" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu thay đổi" }));
    expect(within(dialog).getByText("Họ và tên là bắt buộc.")).toBeInTheDocument();
    expect(field("Họ và tên")).toHaveFocus();
    expect(field("Điện thoại liên hệ")).toHaveAccessibleDescription(/10 chữ số/);
    expect(field("Điện thoại liên hệ")).toHaveAttribute("aria-invalid", "true");
    expect(api.createResource).not.toHaveBeenCalled();

    fireEvent.change(field("Họ và tên"), { target: { value: "Lê Mẫu" } });
    fireEvent.change(field("Khối"), { target: { value: "9" } });
    fireEvent.change(field("Điện thoại liên hệ"), { target: { value: "0901234567" } });
    expect(within(dialog).queryByText(/bắt buộc|10 chữ số/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(api.createResource).toHaveBeenCalledTimes(1));
  });
});
