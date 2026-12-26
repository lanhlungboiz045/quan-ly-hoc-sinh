import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassPage from "../../src/features/classes/ClassPage.jsx";
import ClassPaymentsTab from "../../src/features/classes/ClassPaymentsTab.jsx";
import { getCurrentMonth } from "../../src/lib/clock.js";
import { createQueryClient, keys } from "../../src/lib/queries.js";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  generateInvoices: vi.fn(),
  getClass: vi.fn(),
  listPayments: vi.fn(),
  updatePayment: vi.fn(),
}));

vi.mock("../../src/api.js", () => api);

const exportTable = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/excelFile.js", () => ({ exportTable }));

const notify = vi.fn();
const invoice = (id, full_name, paid, extra) => ({
  id,
  enrollment_id: id + 100,
  billing_month: "2026-12",
  full_name,
  class_name: "Toán 8",
  due_amount_vnd: 750000,
  paid_amount_vnd: paid,
  status: paid >= 750000 ? "PAID" : paid ? "PARTIAL" : "UNPAID",
  paid_at: null,
  note: "",
  ...extra,
});

let classRow;

function renderPage(path = "/classes/8/payments?month=2026-12", role = "ADMIN") {
  const client = createQueryClient();
  const router = createMemoryRouter(
    [
      {
        path: "/classes/:classId",
        element: <ClassPage />,
        children: [
          { index: true, element: <p>Thẻ học sinh</p> },
          { path: "payments", element: <ClassPaymentsTab /> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={{ user: { id: 1, role }, notify }}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { client, router };
}

const findTable = () => screen.findByRole("table", { name: /Học phí tháng/ });
const createButton = () => screen.findByRole("button", { name: "Tạo học phí tháng" });

beforeEach(() => {
  vi.clearAllMocks();
  classRow = {
    id: 8, name: "Toán 8", grade_level: 8, is_active: true, student_count: 2, teachers: [], next_session: null,
    attendance_session_id: null, monthly_fee_vnd: 750000,
    tuition: { month: "2026-12", students_owing: 1, has_invoices: true },
  };
  api.getClass.mockImplementation(async () => classRow);
  api.listPayments.mockResolvedValue([invoice(1, "Nguyễn An", 0), invoice(2, "Lê Chi", 750000)]);
});

describe("class tuition tab", () => {
  it("lists who paid and who still owes for the chosen month", async () => {
    const user = userEvent.setup();
    renderPage("/classes/8/payments?month=2026-11");
    const table = await findTable();

    expect(api.listPayments.mock.calls[0]).toEqual(["2026-11", 8]);
    expect(within(table).getByRole("row", { name: /Nguyễn An/ })).toHaveTextContent("Chưa thu");
    expect(within(table).getByRole("row", { name: /Lê Chi/ })).toHaveTextContent("Đã thu");
    expect(within(table).queryByRole("columnheader", { name: "Lớp" })).not.toBeInTheDocument();
    expect(screen.getByText("Học phí tháng của lớp:").parentElement).toHaveTextContent("750.000");
    expect(screen.getByText("Đã thu", { selector: ".money-card span" }).parentElement).toHaveTextContent("750.000");
    expect(screen.getByText("Còn phải thu").parentElement).toHaveTextContent("750.000");
    expect(screen.getByRole("button", { name: "Xuất Excel" })).toBeEnabled();

    await user.click(within(table).getAllByRole("button", { name: "Biên lai" })[0]);
    expect(screen.getByRole("dialog", { name: "Phiếu thu học phí" })).toHaveTextContent("Nguyễn An");
  });

  it("names the Excel file after the class", async () => {
    const user = userEvent.setup();
    renderPage();
    await findTable();
    await user.click(screen.getByRole("button", { name: "Xuất Excel" }));
    expect(exportTable.mock.calls[0][0].filename).toBe("hoc-phi-Toán 8-2026-12.xlsx");
  });

  it("keeps the chosen month in the URL and falls back on an invalid one", async () => {
    const user = userEvent.setup();
    const { router } = renderPage("/classes/8/payments?month=2026-13");
    await findTable();
    expect(api.listPayments).toHaveBeenLastCalledWith(getCurrentMonth(), 8);

    await user.click(screen.getByRole("button", { name: "Tháng trước" }));
    expect(router.state.location.search).toMatch(/^\?month=\d{4}-\d{2}$/);
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("says clearly when the month has no invoices yet, and generates them for this class only", async () => {
    let rows = [];
    api.listPayments.mockImplementation(async () => rows);
    classRow = { ...classRow, tuition: { month: "2026-12", students_owing: 0, has_invoices: false } };
    api.generateInvoices.mockImplementation(async () => {
      rows = [invoice(1, "Nguyễn An", 0)];
      classRow = { ...classRow, tuition: { month: "2026-12", students_owing: 1, has_invoices: true } };
      return { created: 1, skipped: 0 };
    });
    const user = userEvent.setup();
    const { client } = renderPage();
    client.setQueryData(keys.payments("2026-12", ""), []);
    expect(await screen.findByText("Chưa tạo học phí tháng này")).toBeInTheDocument();
    expect(screen.getByText("Chưa tạo học phí tháng 12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xuất Excel" })).toBeDisabled();

    await user.click(await createButton());
    const dialog = screen.getByRole("dialog", { name: "Tạo hoá đơn tháng" });
    expect(within(dialog).getAllByRole("option").map((option) => option.textContent)).toEqual(["Toán 8"]);
    await user.click(within(dialog).getByRole("button", { name: "Tạo hoá đơn" }));

    expect(api.generateInvoices).toHaveBeenCalledWith(8, "2026-12");
    expect(await findTable()).toHaveTextContent("Nguyễn An");
    expect(await screen.findByRole("link", { name: "1 em còn nợ học phí tháng 12" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Chưa tạo học phí tháng 12")).not.toBeInTheDocument();
    expect(client.getQueryState(keys.payments("2026-12", "")).isInvalidated).toBe(true);
  });

  it("shows the month chosen in the generate dialog afterwards", async () => {
    api.generateInvoices.mockResolvedValue({ created: 2, skipped: 0 });
    const user = userEvent.setup();
    const { router } = renderPage();
    await user.click(await createButton());
    const month = within(screen.getByRole("dialog")).getByLabelText("Tháng");
    await user.clear(month);
    await user.type(month, "2027-01");
    await user.click(screen.getByRole("button", { name: "Tạo hoá đơn" }));
    await waitFor(() => expect(router.state.location.search).toBe("?month=2027-01"));
  });

  it("collects money with the existing dialog and refreshes the owing count", async () => {
    let rows = [invoice(1, "Nguyễn An", 0)];
    api.listPayments.mockImplementation(async () => rows);
    api.updatePayment.mockImplementation(async () => {
      rows = [invoice(1, "Nguyễn An", 750000)];
      classRow = { ...classRow, tuition: { month: "2026-12", students_owing: 0, has_invoices: true } };
    });
    const user = userEvent.setup();
    const { client } = renderPage();
    client.setQueryData(keys.payments("2026-12", ""), rows);
    const table = await findTable();
    expect(screen.getByRole("link", { name: "1 em còn nợ học phí tháng 12" })).toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: "Thu tiền" }));
    await user.click(screen.getByRole("button", { name: /^Thu 750\.000/ }));

    expect(api.updatePayment).toHaveBeenCalledWith(1, expect.objectContaining({ paid_amount_vnd: 750000 }));
    await waitFor(() => expect(screen.queryByText(/còn nợ học phí/)).not.toBeInTheDocument());
    expect(await within(table).findByText("Đã thu", { selector: ".status-pill" })).toBeInTheDocument();
    expect(client.getQueryState(keys.payments("2026-12", "")).isInvalidated).toBe(true);
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/^Đã thu .* của Nguyễn An\.$/));
  });

  it("disables generating when the class has no fee", async () => {
    classRow = { ...classRow, monthly_fee_vnd: 0, tuition: { month: "2026-12", students_owing: 0, has_invoices: false } };
    api.listPayments.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Lớp chưa khai báo học phí tháng. Vào Thêm → Sửa lớp để nhập.")).toBeInTheDocument();
    expect(await createButton()).toBeDisabled();
    expect(screen.queryByText("Chưa tạo học phí tháng 12")).not.toBeInTheDocument();
  });

  it("does not generate or nag for a locked class", async () => {
    classRow = { ...classRow, is_active: false, tuition: { month: "2026-12", students_owing: 0, has_invoices: false } };
    api.listPayments.mockResolvedValue([]);
    renderPage();
    expect(await createButton()).toBeDisabled();
    expect(screen.getByText("Lớp đã khóa nên không tạo thêm học phí.")).toBeInTheDocument();
    expect(screen.queryByText("Chưa tạo học phí tháng 12")).not.toBeInTheDocument();
  });

  it("links the owing count in the header to the month it was counted for", async () => {
    const user = userEvent.setup();
    classRow = { ...classRow, tuition: { month: "2026-11", students_owing: 2, has_invoices: true } };
    const { router } = renderPage("/classes/8");
    const link = await screen.findByRole("link", { name: "2 em còn nợ học phí tháng 11" });
    await user.click(link);
    expect(router.state.location.pathname).toBe("/classes/8/payments");
    expect(router.state.location.search).toBe("?month=2026-11");
    const tabs = screen.getByRole("navigation", { name: "Các thẻ của lớp" });
    expect(within(tabs).getAllByRole("link").map((tab) => tab.textContent)).toEqual(["Học sinh", "Chuyên cần", "Điểm", "Học phí", "Lịch học"]);
    await findTable();
    expect(api.listPayments).toHaveBeenLastCalledWith("2026-11", 8);
  });

  it("offers retry instead of zero totals when the invoices cannot be loaded", async () => {
    api.listPayments.mockRejectedValueOnce(new Error("lỗi"));
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được học phí.");
    expect(screen.queryByText("Còn phải thu")).not.toBeInTheDocument();
    expect(screen.queryByText("Chưa tạo học phí tháng này")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await findTable()).toHaveTextContent("Nguyễn An");
  });

  it("sends a teacher from the tuition tab back to the student tab without calling the API", async () => {
    const { monthly_fee_vnd: _fee, tuition: _tuition, ...forTeacher } = classRow;
    classRow = forTeacher;
    const { router } = renderPage("/classes/8/payments", "TEACHER");
    expect(await screen.findByText("Thẻ học sinh")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/classes/8");
    expect(api.listPayments).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Học phí" })).not.toBeInTheDocument();
  });
});
