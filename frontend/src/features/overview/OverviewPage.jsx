import { formatMoney } from "../../lib/clock.js";
import { ChartSkeleton, MetricSkeleton } from "../../components/LoadingSkeleton.jsx";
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
  const rows = [
    ["Học sinh đang học", data?.activeStudents || 0, "người"],
    ["Lớp đang mở", data?.activeClasses || 0, "lớp"],
    ["Có mặt trong tháng", `${((data?.attendanceRate || 0) * 100).toFixed(1)}%`, "loại trừ nghỉ có phép"],
    ["Tỷ lệ điểm", `${((data?.averageScore || 0) * 100).toFixed(1)}%`, "tổng điểm / tổng tối đa"],
    ["Đã thu", formatMoney(data?.collectedVnd), period],
    ["Còn phải thu", formatMoney(data?.outstandingVnd), period],
  ];

  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>Tổng quan</h1>
          <p className="muted">Số liệu sổ lớp · tháng {period}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="plain-button print-action" onClick={() => printDocument("overview")}>
            In báo cáo tháng
          </button>
          <label>
            Tháng
            <input type="month" value={period} onChange={(event) => onMonth(event.target.value)} />
          </label>
        </div>
      </div>
      {loading ? <MetricSkeleton /> : !hasError && (
        <div className="metric-sheet">
          {rows.map(([name, value, caption]) => (
            <div className="metric" key={name}>
              <span>{name}</span>
              <strong>{value}</strong>
              <small>{caption}</small>
            </div>
          ))}
        </div>
      )}
      <div className="overview-charts">
        <section className="overview-chart">
          <div className="chart-heading">
            <h2>Doanh thu sáu tháng</h2>
            <p className="muted">Đến hạn so với số đã thu</p>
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
            <p className="muted">Tháng {period} · Có mặt và đi trễ, loại trừ nghỉ có phép</p>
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
      <div className="overview-note">
        <h2>Ghi sổ theo buổi học</h2>
        <p>Chuyên cần tính theo đợt ghi danh có hiệu lực vào ngày học. Nghỉ có phép không nằm trong mẫu số.</p>
      </div>
    </section>
  );
}
