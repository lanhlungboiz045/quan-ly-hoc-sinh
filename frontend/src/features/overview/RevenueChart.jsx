import { useId } from "react";
import { formatMoney } from "../../lib/clock.js";
import { chartMaximum, monthAxisLabel } from "./chartData.js";

function compactMoney(value) {
  const amount = Number(value) || 0;
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;
  if (amount >= 1_000) return `${(amount / 1_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ngh`;
  return formatMoney(amount);
}

export default function RevenueChart({ rows }) {
  const titleId = useId();
  const values = rows.flatMap((row) => [row.paid_vnd, row.due_vnd]);
  const maximum = chartMaximum(values);
  const hasRevenue = values.some((value) => Number(value) > 0);
  const plot = { left: 20, top: 40, width: 560, height: 176 };
  const baseY = plot.top + plot.height;
  const groupWidth = plot.width / Math.max(rows.length, 1);
  const barWidth = Math.min(44, groupWidth * 0.48);
  const gridlines = [0, 1, 2].map((step) => plot.top + (plot.height / 3) * step);

  return (
    <figure className={`chart-figure revenue-chart-figure${hasRevenue ? "" : " chart-empty-figure"}`}>
      <svg className="revenue-chart" viewBox="0 0 600 256" role="img" aria-labelledby={`${titleId}-title ${titleId}-desc`}>
        <title id={`${titleId}-title`}>Học phí thực thu sáu tháng gần nhất</title>
        <desc id={`${titleId}-desc`}>Biểu đồ cột số học phí đã thu so với phải thu theo tháng, đơn vị Việt Nam đồng.</desc>
        {gridlines.map((y) => (
          <line key={y} className="chart-grid" x1={plot.left} x2={plot.left + plot.width} y1={y} y2={y} />
        ))}
        <line className="chart-baseline" x1={plot.left} x2={plot.left + plot.width} y1={baseY} y2={baseY} />
        {rows.map((row, index) => {
          const center = plot.left + groupWidth * (index + 0.5);
          const paidAmount = Math.max(0, Number(row.paid_vnd) || 0);
          const dueAmount = Math.max(0, Number(row.due_vnd) || 0);
          const dueHeight = (dueAmount / maximum) * plot.height;
          const paidHeight = (paidAmount / maximum) * plot.height;
          const x = center - barWidth / 2;
          return (
            <g key={row.month}>
              <title>{`${row.month}: đã thu ${formatMoney(paidAmount)} trên ${formatMoney(dueAmount)}`}</title>
              {hasRevenue && (
                <text className="chart-value-label" x={center} y={Math.max(22, baseY - Math.max(paidHeight, dueHeight) - 10)} textAnchor="middle">
                  {compactMoney(paidAmount)}
                </text>
              )}
              <rect className="chart-bar-due" x={x} y={baseY - dueHeight} width={barWidth} height={dueHeight} />
              <rect className={index === rows.length - 1 ? "chart-bar-current" : "chart-bar-paid"} x={x} y={baseY - paidHeight} width={barWidth} height={paidHeight} />
              <text className="chart-month-label" x={center} y={baseY + 24} textAnchor="middle">{monthAxisLabel(row.month)}</text>
            </g>
          );
        })}
      </svg>
      {!hasRevenue && <figcaption className="chart-empty-message">Chưa có dữ liệu doanh thu trong 6 tháng qua</figcaption>}
      <table className="sr-only">
        <caption>Học phí theo tháng, đơn vị đồng Việt Nam</caption>
        <thead><tr><th scope="col">Tháng</th><th scope="col">Đến hạn</th><th scope="col">Đã thu</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.month}>
              <th scope="row">{monthAxisLabel(row.month)}</th>
              <td>{formatMoney(row.due_vnd)}</td>
              <td>{formatMoney(row.paid_vnd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
