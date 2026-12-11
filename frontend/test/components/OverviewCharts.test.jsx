import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RevenueChart from "../../src/features/overview/RevenueChart.jsx";
import AttendanceChart from "../../src/features/overview/AttendanceChart.jsx";

describe("overview charts", () => {
  it("renders zero revenue with finite bars and an accessible data table", () => {
    render(<RevenueChart rows={[{ month: "2026-01", due_vnd: 0, paid_vnd: 0 }]} />);
    const chart = screen.getByRole("img", { name: /Doanh thu sáu tháng/ });
    expect(chart.innerHTML).not.toMatch(/NaN|Infinity/);
    expect([...chart.querySelectorAll(".chart-axis-label")].map((label) => label.textContent)).toEqual(["0 ₫", "01/26"]);
    expect(within(screen.getByRole("table", { name: /Doanh thu theo tháng/ })).getAllByText("0 ₫")).toHaveLength(2);
  });

  it("labels zero attendance and an empty class list without a blank chart", () => {
    const { rerender } = render(<AttendanceChart rows={[{ class_id: 1, class_name: "Toán 8", rate: 0 }]} />);
    expect(screen.getByRole("img", { name: "Tỷ lệ chuyên cần theo lớp" })).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Tỷ lệ chuyên cần theo lớp" })).getByText("0.0%")).toBeInTheDocument();
    rerender(<AttendanceChart rows={[]} />);
    expect(screen.getByText("Chưa có dữ liệu điểm danh trong tháng này.")).toBeInTheDocument();
  });
});
