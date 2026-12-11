import { formatMoney } from "../../lib/clock.js";
import { ChartSkeleton, OverviewSummarySkeleton } from "../../components/LoadingSkeleton.jsx";
import { printDocument } from "../../lib/print.js";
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
  const monthLabel = period.replace("-", "/");

  return (
    <section className="overview-page" aria-label="Bảng điều khiển tổng quan">
      <div className="overview-toolbar">
        <p>Số liệu hoạt động tháng {monthLabel}</p>
        <div className="overview-toolbar-actions">
          <label className="overview-month">
            <span>Tháng</span>
            <input type="month" value={period} onChange={(event) => onMonth(event.target.value)} />
          </label>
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
              <div className="metric">
                <span>Học sinh hoạt động</span>
                <strong>{data?.activeStudents || 0}</strong>
                <small>người</small>
              </div>
              <div className="metric">
                <span>Lớp đang hoạt động</span>
                <strong>{data?.activeClasses || 0}</strong>
                <small>lớp</small>
              </div>
              <div className="metric">
                <span>Tỷ lệ chuyên cần</span>
                <strong>{attendanceRate.toFixed(1)}%</strong>
                <small>có mặt và đi trễ</small>
              </div>
              <div className="metric">
                <span>Điểm trung bình</span>
                <strong>{averageScore.toFixed(2)} / 10</strong>
                <small>tỷ lệ tổng điểm</small>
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
              <div className="metric metric-outstanding">
                <span>Học phí còn nợ</span>
                <strong>{formatMoney(data?.outstandingVnd)}</strong>
                <small>tháng {monthLabel}</small>
              </div>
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
