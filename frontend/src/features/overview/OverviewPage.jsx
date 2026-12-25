import { Link } from "react-router-dom";
import { formatMoney } from "../../lib/clock.js";
import MonthPicker from "../../components/MonthPicker.jsx";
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
  const attendanceRate = (data?.attendanceRate || 0) * 100;
  const averageScore = (data?.averageScore || 0) * 10;
  const collected = Number(data?.collectedVnd) || 0;
  const outstanding = Number(data?.outstandingVnd) || 0;
  const due = collected + outstanding;
  const collectedPercent = due ? Math.floor((collected / due) * 100) : 0;
  const monthLabel = monthAxisLabel(period);
  const monthShortLabel = `Tháng ${monthLabel}`;

  return (
    <section className="overview-page" aria-label="Bảng điều khiển tổng quan">
      <div className="overview-toolbar">
        <MonthPicker value={period} onChange={onMonth} label={monthShortLabel} />
        <button type="button" className="plain-button print-action" onClick={() => printDocument("overview")}>
          In báo cáo
        </button>
      </div>
      {loading ? (
        <OverviewSummarySkeleton />
      ) : !hasError && (
        <section className="overview-summary" aria-label="Chỉ số hoạt động">
          <article className="summary-panel summary-financial">
            <h2>Học phí tháng {monthLabel}</h2>
            <div className="summary-financial-grid">
              <div className="metric metric-collected">
                <span>Đã thu</span>
                <strong>{formatMoney(collected)}</strong>
              </div>
              <Link to="/payments" className="metric metric-outstanding metric-link">
                <span>Học phí còn nợ</span>
                <strong>{formatMoney(outstanding)}</strong>
              </Link>
            </div>
            <div className="fee-progress" aria-hidden="true">
              <i style={{ width: `${collectedPercent}%` }} />
            </div>
            <p className="fee-progress-note">
              {due ? `Đã thu ${collectedPercent}% trên tổng ${formatMoney(due)}.` : "Tháng này chưa có hóa đơn học phí."}
            </p>
          </article>

          <article className="summary-panel summary-academic">
            <h2>Tình hình lớp học</h2>
            <div className="summary-metrics">
              <Link to="/students" className="metric metric-link">
                <span>Học sinh hoạt động</span>
                <strong>{data?.activeStudents || 0}</strong>
              </Link>
              <Link to="/classes" className="metric metric-link">
                <span>Lớp đang hoạt động</span>
                <strong>{data?.activeClasses || 0}</strong>
              </Link>
              <div className="metric">
                <span>Tỷ lệ chuyên cần</span>
                <strong>{attendanceRate.toFixed(1)}%</strong>
              </div>
              <div className="metric">
                <span>Điểm trung bình</span>
                <strong>{averageScore.toFixed(2)}<small> / 10</small></strong>
              </div>
            </div>
          </article>
        </section>
      )}
      <div className="overview-charts">
        <section className="overview-chart">
          <div className="chart-heading">
            <h2>Học phí 6 tháng gần nhất</h2>
            <p className="chart-legend"><span className="legend-paid">Đã thu</span><span className="legend-due">Phải thu</span></p>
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
            <p>Tháng {monthLabel}, không tính nghỉ có phép</p>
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
