import { useId } from "react";
import { formatMoney } from "../../lib/clock.js";
import { chartAxisMaximum, monthAxisLabel } from "./chartData.js";

function axisLabel(value) {
  return formatMoney(Math.round(value));
}

export default function RevenueChart({ rows }) {
  const titleId = useId();
  const values = rows.flatMap((row) => [row.due_vnd, row.paid_vnd]);
  const hasRevenue = values.some((value) => Number.isFinite(Number(value)) && Number(value) > 0);
  const maximum = chartAxisMaximum(values);
  const plot = { left: 52, top: 16, width: 332, height: 154 };
  const baseY = plot.top + plot.height;
  const groupWidth = plot.width / Math.max(rows.length, 1);
  const barWidth = Math.min(18, groupWidth * 0.32);
  const gap = 3;

  return (
    <figure className="chart-figure">
      <div className="chart-legend" aria-hidden="true">
        <span><i className="legend-due" />Đến hạn</span>
        <span><i className="legend-paid" />Đã thu</span>
      </div>
      <svg className="revenue-chart" viewBox="0 0 400 220" role="img" aria-labelledby={`${titleId}-title ${titleId}-desc`}>
        <title id={`${titleId}-title`}>Doanh thu sáu tháng</title>
        <desc id={`${titleId}-desc`}>So sánh số tiền đến hạn và đã thu theo từng tháng, đơn vị đồng Việt Nam.</desc>
        {(hasRevenue ? [0, 1, 2, 3] : [0]).map((step) => {
          const value = (maximum * step) / 3;
          const y = baseY - (plot.height * step) / 3;
          return (
            <g key={step}>
              <line className="chart-grid" x1={plot.left} x2={plot.left + plot.width} y1={y} y2={y} />
              <text className="chart-axis-label" x={plot.left - 4} y={y - 3} textAnchor="end">{axisLabel(value)}</text>
            </g>
          );
        })}
        {rows.map((row, index) => {
          const center = plot.left + groupWidth * (index + 0.5);
          const dueHeight = (Math.max(0, Number(row.due_vnd) || 0) / maximum) * plot.height;
          const paidHeight = (Math.max(0, Number(row.paid_vnd) || 0) / maximum) * plot.height;
          const x = center - barWidth - gap / 2;
          return (
            <g key={row.month}>
              <title>{`${row.month}: đến hạn ${formatMoney(row.due_vnd)}, đã thu ${formatMoney(row.paid_vnd)}`}</title>
              <rect className="chart-bar-due" x={x} y={baseY - dueHeight} width={barWidth} height={dueHeight} />
              <rect className="chart-bar-paid" x={center + gap / 2} y={baseY - paidHeight} width={barWidth} height={paidHeight} />
              <text className="chart-axis-label" x={center} y={baseY + 18} textAnchor="middle">{monthAxisLabel(row.month)}</text>
            </g>
          );
        })}
      </svg>
      <table className="sr-only">
        <caption>Doanh thu theo tháng, đơn vị đồng Việt Nam</caption>
        <thead><tr><th scope="col">Tháng</th><th scope="col">Đến hạn</th><th scope="col">Đã thu</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.month}>
              <th scope="row">{row.month}</th>
              <td>{formatMoney(row.due_vnd)}</td>
              <td>{formatMoney(row.paid_vnd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
