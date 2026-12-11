import { useId } from "react";

function percent(rate) {
  return `${(Math.max(0, Math.min(1, Number(rate) || 0)) * 100).toFixed(1)}%`;
}

export default function AttendanceChart({ rows }) {
  const titleId = useId();
  const rowHeight = 38;
  const height = Math.max(74, rows.length * rowHeight + 8);

  if (!rows.length) {
    return <p className="muted chart-empty">Chưa có dữ liệu điểm danh trong tháng này.</p>;
  }

  return (
    <figure className="chart-figure">
      <svg className="attendance-chart" viewBox={`0 0 520 ${height}`} role="img" aria-labelledby={`${titleId}-title`}>
        <title id={`${titleId}-title`}>Tỷ lệ chuyên cần theo lớp</title>
        {rows.map((row, index) => {
          const y = 10 + index * rowHeight;
          const ratio = Math.max(0, Math.min(1, Number(row.rate) || 0));
          const label = row.class_name.length > 29 ? `${row.class_name.slice(0, 28)}…` : row.class_name;
          const valueTone = ratio >= 0.95 ? "chart-attendance-good" : ratio < 0.85 ? "chart-attendance-warning" : "";
          return (
            <g key={row.class_id}>
              <title>{`${row.class_name}: ${percent(row.rate)}`}</title>
              <text className="chart-class-label" x="0" y={y + 12}>{label}</text>
              <text className={`chart-value-label ${valueTone}`} x="510" y={y + 12} textAnchor="end">{percent(row.rate)}</text>
              <rect className="chart-track" x="0" y={y + 19} width="510" height="7" rx="3.5" />
              <rect className="chart-bar-attendance" x="0" y={y + 19} width={510 * ratio} height="7" rx="3.5" />
              {index < rows.length - 1 && <line className="attendance-divider" x1="0" x2="510" y1={y + 34} y2={y + 34} />}
            </g>
          );
        })}
      </svg>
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
