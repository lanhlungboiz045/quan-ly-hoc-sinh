import { useId } from "react";

function percent(rate) {
  return `${(Math.max(0, Math.min(1, Number(rate) || 0)) * 100).toFixed(1)}%`;
}

export default function AttendanceChart({ rows }) {
  const titleId = useId();
  const rowHeight = 34;
  const height = Math.max(74, rows.length * rowHeight + 20);

  if (!rows.length) {
    return <p className="muted chart-empty">Chưa có dữ liệu điểm danh trong tháng này.</p>;
  }

  return (
    <figure className="chart-figure">
      <svg className="attendance-chart" viewBox={`0 0 400 ${height}`} role="img" aria-labelledby={`${titleId}-title`}>
        <title id={`${titleId}-title`}>Tỷ lệ chuyên cần theo lớp</title>
        {rows.map((row, index) => {
          const y = 18 + index * rowHeight;
          const ratio = Math.max(0, Math.min(1, Number(row.rate) || 0));
          const label = row.class_name.length > 18 ? `${row.class_name.slice(0, 17)}…` : row.class_name;
          return (
            <g key={row.class_id}>
              <title>{`${row.class_name}: ${percent(row.rate)}`}</title>
              <text className="chart-class-label" x="0" y={y + 13}>{label}</text>
              <rect className="chart-track" x="154" y={y} width="190" height="16" rx="3" />
              <rect className="chart-bar-attendance" x="154" y={y} width={190 * ratio} height="16" rx="3" />
              <text className="chart-value-label" x="398" y={y + 13} textAnchor="end">{percent(row.rate)}</text>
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
