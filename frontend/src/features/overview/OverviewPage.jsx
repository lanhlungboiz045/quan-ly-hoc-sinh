import { useRef } from "react";
import { Link } from "react-router-dom";
import { formatMoney, shiftMonth } from "../../lib/clock.js";
import { ChartSkeleton, OverviewSummarySkeleton } from "../../components/LoadingSkeleton.jsx";
import { printDocument } from "../../lib/print.js";
import { monthAxisLabel } from "./chartData.js";
import RevenueChart from "./RevenueChart.jsx";
import AttendanceChart from "./AttendanceChart.jsx";

export default function OverviewPage({
  data,
  loading,
  hasError,
  period,
  onMonth,
  trends,
  trendsLoading,
  trendsError,
  onRetryTrends,
}) {
  const monthInputRef = useRef(null);
  const attendanceRate = (data?.attendanceRate || 0) * 100;
  const averageScore = (data?.averageScore || 0) * 10;
  const monthLabel = monthAxisLabel(period);
  const monthShortLabel = `Tháng ${monthLabel}`;

  function openMonthPicker() {
    const input = monthInputRef.current;
    if (typeof input?.showPicker === "function") input.showPicker();
    else {
      input?.focus();
      input?.click();
    }
  }

  return (
    <section className="overview-page" aria-label="Bảng điều khiển tổng quan">
      <div className="overview-toolbar">
        <p>Số liệu hoạt động tháng {monthLabel}</p>
        <div className="overview-toolbar-actions">
          <div className="overview-month" role="group" aria-label="Điều hướng tháng">
            <button type="button" className="month-step" aria-label="Tháng trước" onClick={() => onMonth(shiftMonth(period, -1))}>
              <svg className="month-step-icon" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M10 3.5 5.5 8l4.5 4.5" />
              </svg>
            </button>
            <span className="month-divider" aria-hidden="true" />
            <button type="button" className="month-picker" onClick={openMonthPicker}>
              <svg className="month-calendar-icon" viewBox="0 0 16 16" aria-hidden="true">
                <rect x="2" y="3.2" width="12" height="10.8" rx="2" />
                <path d="M5.2 1.8v2.6M10.8 1.8v2.6M2 6.8h12" />
              </svg>
              <strong>{monthShortLabel}</strong>
              <svg className="month-caret-icon" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4.5 6.5 8 10l3.5-3.5" />
              </svg>
              <input
                ref={monthInputRef}
                type="month"
                value={period}
                aria-label="Chọn tháng"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => onMonth(event.target.value)}
              />
            </button>
            <span className="month-divider" aria-hidden="true" />
            <button type="button" className="month-step" aria-label="Tháng tiếp theo" onClick={() => onMonth(shiftMonth(period, 1))}>
              <svg className="month-step-icon" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6 3.5 10.5 8 6 12.5" />
              </svg>
            </button>
          </div>
          <button type="button" className="plain-button print-action" onClick={() => printDocument("overview")}>
            In báo cáo
          </button>
        </div>
      </div>
      {loading ? (
        <OverviewSummarySkeleton />
      ) : !hasError && (
        <section className="overview-summary" aria-label="Chỉ số hoạt động">
          <article className="summary-panel summary-academic">
            <header className="summary-heading">
              <h2>Tình hình học vụ</h2>
              <span>Tháng {monthLabel}</span>
            </header>
            <div className="summary-metrics">
              <Link to="/students" className="metric metric-link">
                <span>Học sinh hoạt động</span>
                <strong>{data?.activeStudents || 0}</strong>
                <small>người</small>
              </Link>
              <Link to="/classes" className="metric metric-link">
                <span>Lớp đang hoạt động</span>
                <strong>{data?.activeClasses || 0}</strong>
                <small>lớp</small>
              </Link>
              <div className="metric">
                <span>Tỷ lệ chuyên cần</span>
                <strong>{attendanceRate.toFixed(1)}%</strong>
                <small>có mặt và đi trễ</small>
              </div>
              <div className="metric">
                <span>Điểm trung bình</span>
                <strong>{averageScore.toFixed(2)} / 10</strong>
                <small>tất cả bài kiểm tra</small>
              </div>
            </div>
          </article>

          <article className="summary-panel summary-financial">
            <header className="summary-heading">
              <h2>Học phí tháng {monthLabel}</h2>
            </header>
            <div className="summary-financial-grid">
              <div className="metric metric-collected">
                <span>Tổng học phí đã thu</span>
                <strong>{formatMoney(data?.collectedVnd)}</strong>
                <small>tháng {monthLabel}</small>
              </div>
              <Link to="/payments" className="metric metric-outstanding metric-link">
                <span>Học phí còn nợ</span>
                <strong>{formatMoney(data?.outstandingVnd)}</strong>
                <small>tháng {monthLabel}</small>
              </Link>
            </div>
          </article>
        </section>
      )}
      <div className="overview-charts">
        <section className="overview-chart">
          <div className="chart-heading">
            <h2>Xu hướng doanh thu</h2>
            <p>Học phí thực thu 6 tháng gần nhất</p>
          </div>
          {trendsLoading ? (
            <ChartSkeleton />
          ) : trendsError ? (
            <div className="notice error" role="alert">
              Không tải được xu hướng doanh thu.{" "}
              <button type="button" className="plain-button" onClick={onRetryTrends}>Thử lại</button>
            </div>
          ) : (
            <RevenueChart rows={trends?.revenue || []} />
          )}
        </section>
        <section className="overview-chart">
          <div className="chart-heading">
            <h2>Chuyên cần theo lớp</h2>
            <p>Tháng {monthLabel} · Loại trừ nghỉ có phép</p>
          </div>
          {trendsLoading ? (
            <ChartSkeleton />
          ) : trendsError ? (
            <div className="notice error" role="alert">
              Không tải được tỷ lệ chuyên cần.{" "}
              <button type="button" className="plain-button" onClick={onRetryTrends}>Thử lại</button>
            </div>
          ) : (
            <AttendanceChart rows={trends?.attendanceByClass || []} />
          )}
        </section>
      </div>
    </section>
  );
}
