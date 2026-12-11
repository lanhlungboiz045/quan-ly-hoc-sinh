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
