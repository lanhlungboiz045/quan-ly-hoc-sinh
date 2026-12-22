import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import RevenueChart from "../../src/features/overview/RevenueChart.jsx";
import AttendanceChart from "../../src/features/overview/AttendanceChart.jsx";
import OverviewPage from "../../src/features/overview/OverviewPage.jsx";

describe("overview charts", () => {
  it("renders zero revenue with finite bars and an accessible data table", () => {
    const rows = Array.from({ length: 6 }, (_, index) => ({
      month: `2026-${String(index + 1).padStart(2, "0")}`,
      due_vnd: 0,
      paid_vnd: 0,
    }));
    render(<RevenueChart rows={rows} />);
    const chart = screen.getByRole("img", { name: /Học phí thực thu sáu tháng/ });
    expect(chart.innerHTML).not.toMatch(/NaN|Infinity/);
    expect([...chart.querySelectorAll(".chart-month-label")].map((label) => label.textContent)).toEqual([
      "01/2026", "02/2026", "03/2026", "04/2026", "05/2026", "06/2026",
    ]);
    expect(screen.getByText("Chưa có dữ liệu doanh thu trong 6 tháng qua")).toBeInTheDocument();
    expect(chart.querySelectorAll(".chart-grid")).toHaveLength(3);
    expect(within(screen.getByRole("table", { name: /Học phí theo tháng/ })).getAllByText("0 ₫")).toHaveLength(12);
  });

  it("labels zero attendance and an empty class list without a blank chart", () => {
    const { rerender } = render(
      <MemoryRouter>
        <AttendanceChart rows={[{ class_id: 1, class_name: "Toán 8", rate: 0 }]} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("img", { name: "Tỷ lệ chuyên cần theo lớp" })).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Tỷ lệ chuyên cần theo lớp" })).getByText("0.0%")).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <AttendanceChart rows={[]} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Chưa có dữ liệu điểm danh trong tháng này.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Điểm danh ngay" })).toHaveAttribute("href", "/attendance");
  });

  it("opens the native month picker when the selected month is clicked", () => {
    const { container } = render(
      <MemoryRouter>
        <OverviewPage
          data={{}}
          loading={false}
          hasError={false}
          period="2026-12"
          onMonth={() => {}}
          trends={{ revenue: [], attendanceByClass: [] }}
          trendsLoading={false}
          trendsError={null}
          onRetryTrends={() => {}}
        />
      </MemoryRouter>,
    );
    const input = container.querySelector('input[type="month"]');
    const showPicker = vi.fn();
    Object.defineProperty(input, "showPicker", { configurable: true, value: showPicker });

    fireEvent.click(screen.getByRole("button", { name: "Tháng 12/2026" }));

    expect(showPicker).toHaveBeenCalledOnce();
  });

  it("links overview KPIs to their matching pages", () => {
    render(
      <MemoryRouter>
        <OverviewPage
          data={{}}
          loading={false}
          hasError={false}
          period="2026-12"
          onMonth={() => {}}
          trends={{ revenue: [], attendanceByClass: [] }}
          trendsLoading={false}
          trendsError={null}
          onRetryTrends={() => {}}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /Học sinh hoạt động/ })).toHaveAttribute("href", "/students");
    expect(screen.getByRole("link", { name: /Lớp đang hoạt động/ })).toHaveAttribute("href", "/classes");
    expect(screen.getByRole("link", { name: /Học phí còn nợ/ })).toHaveAttribute("href", "/payments");
  });
});
