import { formatMoney } from "../../lib/clock.js";

export default function OverviewPage({ data, loading, period, onMonth }) {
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
          <p className="muted">Số liệu sổ lớp theo tháng</p>
        </div>
        <label>
          Tháng
          <input type="month" value={period} onChange={(event) => onMonth(event.target.value)} />
        </label>
      </div>
      {loading ? <p className="muted" role="status">Đang tải số liệu…</p> : (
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
      <div className="overview-note">
        <h2>Ghi sổ theo buổi học</h2>
        <p>Chuyên cần tính theo đợt ghi danh có hiệu lực vào ngày học. Nghỉ có phép không nằm trong mẫu số.</p>
      </div>
    </section>
  );
}
