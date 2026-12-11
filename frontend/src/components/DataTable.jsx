import { useEffect, useMemo, useState } from "react";
import { pageRows, sortRows } from "./dataTable.js";

export { pageRows, sortRows } from "./dataTable.js";

export default function DataTable({
  caption,
  columns,
  rows,
  renderCell = (row, column) => row[column.key],
  renderActions,
  pageSize = 50,
  className = "",
}) {
  const [sortKey, setSortKey] = useState(null);
  const [sortDirection, setSortDirection] = useState("asc");
  const [page, setPage] = useState(1);
  const size = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 50;
  const sortedRows = useMemo(
    () => (sortKey ? sortRows(rows, sortKey, sortDirection, columns.find((column) => column.key === sortKey)?.numeric) : rows),
    [columns, rows, sortDirection, sortKey],
  );
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / size));
  const visiblePage = Math.min(page, pageCount);
  const visibleRows = pageRows(sortedRows, visiblePage, size);
  const firstItem = sortedRows.length ? (visiblePage - 1) * size + 1 : 0;
  const lastItem = Math.min(visiblePage * size, sortedRows.length);

  useEffect(() => {
    setPage(1);
  }, [rows]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function toggleSort(column) {
    setPage(1);
    if (sortKey === column.key) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(column.key);
      setSortDirection("asc");
    }
  }

  return (
    <div className="table-scroll data-table-scroll">
      <table className={`data-table ${className}`.trim()}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => {
              const active = sortKey === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
                >
                  <button
                    type="button"
                    className="table-sort"
                    aria-label={`Sắp xếp theo ${column.label}${active ? (sortDirection === "asc" ? ", tăng dần" : ", giảm dần") : ""}`}
                    onClick={() => toggleSort(column)}
                  >
                    {column.label}
                    <span aria-hidden="true">{active ? (sortDirection === "asc" ? " ↑" : " ↓") : ""}</span>
                  </button>
                </th>
              );
            })}
            {renderActions && <th scope="col">Thao tác</th>}
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => (
                <td key={column.key} data-label={column.label}>
                  {renderCell(row, column)}
                </td>
              ))}
              {renderActions && <td className="row-actions" data-label="Thao tác">{renderActions(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="data-table-pagination" role="group" aria-label="Phân trang danh sách">
        <span>
          {firstItem}–{lastItem} / {sortedRows.length} bản ghi
        </span>
        <div>
          <button
            type="button"
            className="plain-button"
            aria-label="Trang trước"
            disabled={visiblePage <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Trước
          </button>
          <span aria-live="polite">Trang {visiblePage} / {pageCount}</span>
          <button
            type="button"
            className="plain-button"
            aria-label="Trang sau"
            disabled={visiblePage >= pageCount}
            onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
          >
            Sau
          </button>
        </div>
      </div>
    </div>
  );
}
