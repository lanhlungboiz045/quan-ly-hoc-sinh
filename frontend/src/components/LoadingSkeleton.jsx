export function TableSkeleton({ columns, rows = 5 }) {
  return (
    <div className="loading-skeleton table-skeleton" aria-busy="true" aria-label="Đang tải dữ liệu">
      {Array.from({ length: rows }, (_, row) => (
        <div className="skeleton-row" style={{ "--skeleton-columns": columns }} key={row}>
          {Array.from({ length: columns }, (_, column) => (
            <span className="skeleton-cell" aria-hidden="true" key={column} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function MetricSkeleton({ count = 6 }) {
  return (
    <div className="metric-sheet metric-skeleton" aria-busy="true" aria-label="Đang tải dữ liệu">
      {Array.from({ length: count }, (_, index) => (
        <div className="metric" aria-hidden="true" key={index}>
          <span className="skeleton-cell" />
          <strong className="skeleton-cell" />
          <small className="skeleton-cell" />
        </div>
      ))}
    </div>
  );
}

export function OverviewSummarySkeleton() {
  const metric = (key) => (
    <div className="metric" aria-hidden="true" key={key}>
      <span className="skeleton-cell" />
      <strong className="skeleton-cell" />
      <small className="skeleton-cell" />
    </div>
  );

  return (
    <section className="overview-summary overview-summary-skeleton" aria-busy="true" aria-label="Đang tải chỉ số tổng quan">
      <article className="summary-panel">
        <header className="summary-heading"><span className="skeleton-cell" /></header>
        <div className="summary-metrics">{["students", "classes", "attendance", "grades"].map(metric)}</div>
      </article>
      <article className="summary-panel">
        <header className="summary-heading"><span className="skeleton-cell" /></header>
        <div className="summary-financial-grid">{["collected", "outstanding"].map(metric)}</div>
      </article>
    </section>
  );
}

export function ChartSkeleton() {
  return (
    <div className="loading-skeleton chart-skeleton" aria-busy="true" aria-label="Đang tải dữ liệu">
      <span className="skeleton-cell" aria-hidden="true" />
      <span className="skeleton-cell" aria-hidden="true" />
      <span className="skeleton-cell" aria-hidden="true" />
      <span className="skeleton-cell" aria-hidden="true" />
    </div>
  );
}
