import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassesPage from "../../src/features/classes/ClassesPage.jsx";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  assignClassTeachers: vi.fn(),
  createResource: vi.fn(),
  deleteResource: vi.fn(),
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
          <ClassesPage />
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

  it("opens class details and the active student roster from the class name", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Xem chi tiết lớp Toán 8" }));

    const dialog = await screen.findByRole("dialog", { name: "Chi tiết lớp Toán 8" });
    expect(dialog).toHaveTextContent("Lớp củng cố kiến thức nền tảng.");
    expect(dialog).toHaveTextContent("750.000 ₫");
    expect(dialog).toHaveTextContent("Cô Lan");
    expect(await screen.findByText("Nguyễn An")).toBeInTheDocument();
    expect(screen.queryByText("Trần Bình")).not.toBeInTheDocument();
  });
});
