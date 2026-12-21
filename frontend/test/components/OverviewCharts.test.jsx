import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RevenueChart from "../../src/features/overview/RevenueChart.jsx";
import AttendanceChart from "../../src/features/overview/AttendanceChart.jsx";
import OverviewPage from "../../src/features/overview/OverviewPage.jsx";

describe("overview charts", () => {
  it("renders zero revenue with finite bars and an accessible data table", () => {
    render(<RevenueChart rows={[{ month: "2026-01", due_vnd: 0, paid_vnd: 0 }]} />);
    const chart = screen.getByRole("img", { name: /Học phí thực thu sáu tháng/ });
    expect(chart.innerHTML).not.toMatch(/NaN|Infinity/);
    expect([...chart.querySelectorAll(".chart-month-label")].map((label) => label.textContent)).toEqual(["Th 01"]);
    expect(within(screen.getByRole("table", { name: /Học phí theo tháng/ })).getAllByText("0 ₫")).toHaveLength(2);
  });

  it("labels zero attendance and an empty class list without a blank chart", () => {
    const { rerender } = render(<AttendanceChart rows={[{ class_id: 1, class_name: "Toán 8", rate: 0 }]} />);
    expect(screen.getByRole("img", { name: "Tỷ lệ chuyên cần theo lớp" })).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Tỷ lệ chuyên cần theo lớp" })).getByText("0.0%")).toBeInTheDocument();
    rerender(<AttendanceChart rows={[]} />);
    expect(screen.getByText("Chưa có dữ liệu điểm danh trong tháng này.")).toBeInTheDocument();
  });

  it("opens the native month picker when the selected month is clicked", () => {
    const { container } = render(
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
      />,
    );
    const input = container.querySelector('input[type="month"]');
    const showPicker = vi.fn();
    Object.defineProperty(input, "showPicker", { configurable: true, value: showPicker });

    fireEvent.click(screen.getByRole("button", { name: "Tháng 12 / 2026" }));

    expect(showPicker).toHaveBeenCalledOnce();
  });
});
