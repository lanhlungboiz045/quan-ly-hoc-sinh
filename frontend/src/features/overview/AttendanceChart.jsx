import { useId } from "react";
import { Link } from "react-router-dom";

function percent(rate) {
  return `${(Math.max(0, Math.min(1, Number(rate) || 0)) * 100).toFixed(1)}%`;
}

export default function AttendanceChart({ rows }) {
  const titleId = useId();

  if (!rows.length) {
    return (
      <figure className="chart-figure attendance-chart-figure chart-empty-figure">
        <div className="chart-empty-state" role="status">
          <svg className="chart-empty-icon" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M10 5.5h12a2 2 0 0 1 2 2v19H8v-19a2 2 0 0 1 2-2Z" />
            <path d="M12 5.5v-2h8v2M12 14l2.5 2.5L20 11M12 22h8" />
          </svg>
          <p>Chưa có dữ liệu điểm danh trong tháng này.</p>
          <Link className="chart-empty-action" to="/attendance">Điểm danh ngay</Link>
        </div>
      </figure>
    );
  }

  return (
    <figure className="chart-figure">
      <div className="attendance-chart" role="img" aria-labelledby={titleId}>
        <span id={titleId} className="sr-only">Tỷ lệ chuyên cần theo lớp</span>
        {rows.map((row) => {
          const ratio = Math.max(0, Math.min(1, Number(row.rate) || 0));
          return (
            <div key={row.class_id} className={`attendance-bar${ratio < 0.85 ? " is-low" : ""}`}>
              <span>{row.class_name}</span>
              <strong>{percent(row.rate)}</strong>
              <i><b style={{ width: `${ratio * 100}%` }} /></i>
            </div>
          );
        })}
      </div>
      <table className="sr-only">
        <caption>Tỷ lệ chuyên cần theo lớp</caption>
        <thead><tr><th scope="col">Lớp</th><th scope="col">Tỷ lệ chuyên cần</th></tr></thead>
        <tbody>
          {rows.map((row) => <tr key={row.class_id}><th scope="row">{row.class_name}</th><td>{percent(row.rate)}</td></tr>)}
        </tbody>
      </table>
    </figure>
  );
}
