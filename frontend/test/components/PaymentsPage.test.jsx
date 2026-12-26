import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useSearchParams } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PaymentsPage from "../../src/features/payments/PaymentsPage.jsx";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({
  generateInvoices: vi.fn(),
  importClass: vi.fn(),
  listPayments: vi.fn(),
  listResource: vi.fn(),
  updatePayment: vi.fn(),
}));

vi.mock("../../src/api.js", () => api);

const payment = {
  id: 1,
  enrollment_id: 7,
  billing_month: "2026-12",
  full_name: "Nguyễn An",
  class_name: "Toán 8",
  due_amount_vnd: 500000,
  paid_amount_vnd: 0,
  status: "UNPAID",
  paid_at: null,
  note: "",
};

function CurrentSearch() {
  const [params] = useSearchParams();
  return <output data-testid="search-params">{params.toString()}</output>;
}

function renderPage(notify, url = "/payments?month=2026-12") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={{ user: { id: 1, role: "ADMIN" }, notify }}>
        <MemoryRouter initialEntries={[url]}>
          <PaymentsPage />
          <CurrentSearch />
        </MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
}

describe("PaymentsPage", () => {
  beforeEach(() => {
    api.listPayments.mockResolvedValue([payment]);
    api.listResource.mockResolvedValue([{ id: 3, name: "Toán 8", is_active: 1, monthly_fee_vnd: 500000 }]);
  });

  it("keeps month and class filters in the URL", async () => {
    const user = userEvent.setup();
    renderPage(vi.fn());
    await screen.findByText("Nguyễn An");

    expect(screen.getByRole("columnheader", { name: "Đến hạn" })).toHaveClass("num");
    expect(screen.getByRole("columnheader", { name: "Đã thu" })).toHaveClass("num");
    await user.selectOptions(screen.getByRole("combobox", { name: "Lớp" }), "3");
    fireEvent.change(screen.getByLabelText("Tháng"), { target: { value: "2026-11" } });

    await waitFor(() => expect(screen.getByTestId("search-params")).toHaveTextContent("month=2026-11"));
    expect(screen.getByTestId("search-params")).toHaveTextContent("class=3");
  });

  it("filters outstanding invoices without changing the month summary", async () => {
    api.listPayments.mockResolvedValueOnce([
      payment,
      {
        ...payment,
        id: 2,
        full_name: "Lê Chi",
        paid_amount_vnd: 500000,
        status: "PAID",
      },
    ]);
    renderPage(vi.fn());
    await screen.findByText("Nguyễn An");
    fireEvent.change(screen.getByRole("combobox", { name: "Trạng thái" }), {
      target: { value: "OUTSTANDING" },
    });

    expect(screen.getByText("Nguyễn An")).toBeInTheDocument();
    expect(screen.queryByText("Lê Chi")).not.toBeInTheDocument();
    expect(screen.getByText("Đã thu tháng 12/2026").parentElement).toHaveTextContent("500.000");
  });

  it("opens with the outstanding filter from the URL", async () => {
    api.listPayments.mockResolvedValue([
      payment,
      { ...payment, id: 2, full_name: "Lê Chi", paid_amount_vnd: 500000, status: "PAID" },
    ]);
    const { unmount } = renderPage(vi.fn(), "/payments?status=OUTSTANDING");
    const search = () => screen.getByTestId("search-params");

    expect(await screen.findByText("Nguyễn An")).toBeInTheDocument();
    expect(screen.queryByText("Lê Chi")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Trạng thái" })).toHaveValue("OUTSTANDING");

    fireEvent.change(screen.getByLabelText("Tháng"), { target: { value: "2026-11" } });
    await waitFor(() => expect(search()).toHaveTextContent("month=2026-11"));
    expect(search()).toHaveTextContent("status=OUTSTANDING");
    fireEvent.change(screen.getByRole("combobox", { name: "Lớp" }), { target: { value: "3" } });
    await waitFor(() => expect(search()).toHaveTextContent("class=3"));
    expect(search()).toHaveTextContent("status=OUTSTANDING");

    fireEvent.change(screen.getByRole("combobox", { name: "Trạng thái" }), { target: { value: "" } });
    await waitFor(() => expect(search()).not.toHaveTextContent("status"));
    unmount();

    renderPage(vi.fn(), "/payments?status=LẠ");
    expect(await screen.findByText("Lê Chi")).toBeInTheDocument();
    expect(screen.getByText("Nguyễn An")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Trạng thái" })).toHaveValue("");
  });

  it("blocks a collection date that is blank or in the future", async () => {
    renderPage(vi.fn());
    await screen.findByText("Nguyễn An");
    fireEvent.click(screen.getByRole("button", { name: "Thu tiền" }));
    const date = screen.getByLabelText("Ngày thu");
    const submit = screen.getByRole("button", { name: /^Thu 500\.000/ });
    expect(submit).toBeEnabled();
    fireEvent.change(date, { target: { value: "2099-01-01" } });
    expect(submit).toBeDisabled();
    expect(date).toHaveAccessibleDescription(/tương lai/);
    fireEvent.change(date, { target: { value: "" } });
    expect(submit).toBeDisabled();
  });

  it("formats collections and does not claim payment success when the API fails", async () => {
    const user = userEvent.setup();
    const notify = vi.fn();
    api.updatePayment.mockRejectedValueOnce(new Error("Mất kết nối"));
    renderPage(notify);

    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Thu tiền" }));
    const amount = screen.getByRole("textbox", { name: "Số tiền thu lần này (VND)" });
    expect(amount).toHaveValue("500.000");
    await user.clear(amount);
    await user.type(amount, "600000");
    expect(screen.getByText("Số tiền không được vượt quá 500.000 ₫.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Thu 600\.000/ })).toBeDisabled();

    await user.clear(amount);
    await user.type(amount, "500000");
    await user.click(screen.getByRole("button", { name: /Thu 500\.000/ }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringMatching(/^Mất kết nối Chưa rõ lần thu này đã được ghi hay chưa/), "error"));
    expect(screen.getByRole("dialog", { name: "Thu tiền · Nguyễn An" })).toBeInTheDocument();
    expect(notify).not.toHaveBeenCalledWith(expect.stringMatching(/^Đã thu/));
  });

  it("closes the dialog and shows the new amounts when the invoice was collected elsewhere", async () => {
    const user = userEvent.setup();
    const notify = vi.fn();
    const message = "Số tiền đã thu vừa thay đổi nên lần thu này chưa được ghi.";
    api.updatePayment.mockImplementationOnce(async () => {
      api.listPayments.mockResolvedValue([{ ...payment, paid_amount_vnd: 300000, status: "PARTIAL" }]);
      throw Object.assign(new Error(message), { status: 409 });
    });
    renderPage(notify);
    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Thu tiền" }));
    await user.click(screen.getByRole("button", { name: /^Thu 500\.000/ }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith(message, "error"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Thu tiền" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Thu tiền" }));
    expect(screen.getByRole("textbox", { name: "Số tiền thu lần này (VND)" })).toHaveValue("200.000");
    expect(notify).not.toHaveBeenCalledWith(expect.stringMatching(/^Đã thu/));
  });

  it("refreshes the paid amount after a lost response so a recorded collection is visible", async () => {
    const user = userEvent.setup();
    const notify = vi.fn();
    api.updatePayment.mockImplementationOnce(async () => {
      api.listPayments.mockResolvedValue([{ ...payment, paid_amount_vnd: 200000, status: "PARTIAL" }]);
      throw new Error("Không thể kết nối máy chủ.");
    });
    renderPage(notify);
    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Thu tiền" }));
    await user.click(screen.getByRole("button", { name: /^Thu 500\.000/ }));

    await waitFor(() => expect(screen.getByRole("row", { name: /Nguyễn An/, hidden: true })).toHaveTextContent("200.000"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps the dialog locked until the new amounts arrive after a conflict", async () => {
    const user = userEvent.setup();
    const notify = vi.fn();
    let finishRefresh;
    api.updatePayment.mockImplementationOnce(async () => {
      api.listPayments.mockImplementation(() => new Promise((resolve) => { finishRefresh = resolve; }));
      throw Object.assign(new Error("Đã thay đổi"), { status: 409 });
    });
    renderPage(notify);
    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Thu tiền" }));
    await user.click(screen.getByRole("button", { name: /^Thu 500\.000/ }));

    await waitFor(() => expect(finishRefresh).toBeDefined());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();
    finishRefresh([{ ...payment, paid_amount_vnd: 300000, status: "PARTIAL" }]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("pages through twenty invoices and returns to the first page when a filter changes", async () => {
    api.listPayments.mockResolvedValue(Array.from({ length: 25 }, (_, index) => ({ ...payment, id: index + 1, full_name: `Em ${index + 1}` })));
    const user = userEvent.setup();
    renderPage(vi.fn());
    await screen.findByText("Em 1");
    expect(screen.queryByText("Em 21")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sau" }));
    expect(screen.getByText("Hiển thị 21–25 trên 25 hóa đơn")).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Trạng thái" }), "UNPAID");
    expect(screen.getByText("Hiển thị 1–20 trên 25 hóa đơn")).toBeInTheDocument();
  });

  it("closes the generate dialog and shows the generated class", async () => {
    api.generateInvoices.mockResolvedValue({ created: 2, skipped: 1 });
    const notify = vi.fn();
    const user = userEvent.setup();
    renderPage(notify);
    await screen.findByText("Nguyễn An");
    await user.click(screen.getByRole("button", { name: "Tạo hóa đơn" }));
    await user.click(screen.getByRole("button", { name: "Tạo hoá đơn" }));

    expect(api.generateInvoices).toHaveBeenCalledWith(3, "2026-12");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId("search-params")).toHaveTextContent("class=3"));
    expect(notify).toHaveBeenCalledWith("Đã tạo 2 hoá đơn, bỏ qua 1 hoá đơn đã có.");
  });
});
