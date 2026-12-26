import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassesPage from "../../src/features/classes/ClassesPage.jsx";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({ listResource: vi.fn() }));

vi.mock("../../src/api.js", async (importOriginal) => ({ ...(await importOriginal()), ...api }));

function renderPage(role = "ADMIN") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={{ user: { id: 1, role }, notify: vi.fn() }}>
        <MemoryRouter initialEntries={["/classes"]}>
          <Routes>
            <Route path="/classes" element={<ClassesPage />} />
            <Route path="/classes/8" element={<p>Trang lớp 8</p>} />
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
}

const noTeacherClasses = "Bạn chưa được phân công lớp nào. Hãy liên hệ quản lý.";

describe("ClassesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listResource.mockResolvedValue([
      { id: 8, name: "Toán 8", grade_level: 8, student_count: 1, teachers: [], is_active: true },
      { id: 9, name: "Văn 9", grade_level: 9, student_count: 0, teachers: [], is_active: false },
    ]);
  });

  it("keeps the class list concise and opens the page of a class", async () => {
    const user = userEvent.setup();
    renderPage();
    const table = await screen.findByRole("table", { name: "Danh sách Lớp học" });
    expect(within(table).getByRole("columnheader", { name: /Lớp/ })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: /Khối/ })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: /Số học sinh/ })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: /Tình trạng/ })).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /Mô tả/ })).not.toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /Thao tác/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thêm lớp" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nhập lớp Excel" })).toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: "Xem chi tiết lớp Toán 8" }));
    expect(await screen.findByText("Trang lớp 8")).toBeInTheDocument();
  });

  it("shows a teacher their classes without management buttons or fees", async () => {
    renderPage("TEACHER");
    const table = await screen.findByRole("table", { name: "Danh sách Lớp học" });
    expect(within(table).getAllByRole("button", { name: /^Xem chi tiết lớp/ })).toHaveLength(2);
    expect(within(table).getByText("Đã khóa")).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /Học phí/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Thêm|Nhập|Sửa|Khóa lớp/ })).not.toBeInTheDocument();
  });

  it("tells a teacher without classes to ask the manager", async () => {
    api.listResource.mockResolvedValue([]);
    renderPage("TEACHER");
    expect(await screen.findByText(noTeacherClasses)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Thêm/ })).not.toBeInTheDocument();
  });

  it("does not claim a teacher has no classes when the list failed to load", async () => {
    api.listResource.mockRejectedValue(new Error("Không thể kết nối máy chủ."));
    renderPage("TEACHER");
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được danh sách.");
    expect(screen.queryByText(noTeacherClasses)).not.toBeInTheDocument();
  });
});
