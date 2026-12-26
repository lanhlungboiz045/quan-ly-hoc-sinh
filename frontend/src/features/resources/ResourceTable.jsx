import { Link } from "react-router-dom";
import { formatTime } from "../../lib/clock.js";
import { formatDay, show } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";
import { titles } from "../../lib/nav.js";
import DataTable from "../../components/DataTable.jsx";

const numericColumns = new Set(["id", "student_count", "monthly_fee_vnd"]);

export default function ResourceTable({
  resource,
  schema,
  rows,
  user,
  busy,
  onEdit,
  onAssign,
  onEnroll,
  onViewClass,
  onLeave,
  onToggle,
  onRemove,
}) {
  const columns = schema.cols.map(([key, label]) => ({ key, label, numeric: numericColumns.has(key) }));

  function renderActions(row) {
    return (
      <>
        {resource === "schedules" && (
          <Link
            className="text-action"
            to={toPath("attendance", { session: row.id })}
            aria-label={`Điểm danh ${row.class_name} lúc ${formatTime(row.starts_at)} ngày ${formatDay(row.starts_at)}`}
          >
            Điểm danh
          </Link>
        )}
        <button type="button" disabled={busy} className="text-action" onClick={() => onEdit(row)}>
          Sửa
        </button>
        {resource === "classes" && (
          <>
            <button type="button" disabled={busy} className="text-action" onClick={() => onAssign(row)}>
              Gán giáo viên
            </button>
            <button type="button" disabled={busy} className="text-action" onClick={() => onEnroll(row)}>
              Xếp học sinh
            </button>
            <button type="button" disabled={busy} className="text-action" onClick={() => onLeave(row)}>
              Rút học sinh
            </button>
            <button type="button" disabled={busy} className="text-action" onClick={() => onToggle(row)}>
              {row.is_active ? "Khóa lớp" : "Mở lớp"}
            </button>
          </>
        )}
        {resource === "users" && (
          <button type="button" disabled={busy} className="text-action" onClick={() => onToggle(row)}>
            {row.is_active ? "Khóa tài khoản" : "Mở khóa"}
          </button>
        )}
        {resource === "students" && user.role === "ADMIN" && (
          <>
            <button type="button" disabled={busy} className="text-action" onClick={() => onToggle(row)}>
              {row.status === "ACTIVE" ? "Đánh dấu đã nghỉ" : "Đánh dấu đang học"}
            </button>
            <button
              type="button"
              disabled={busy}
              className="text-action danger-text"
              onClick={() => onRemove(row)}
            >
              Xóa
            </button>
          </>
        )}
        {["schedules", "attendance", "grades", "payments"].includes(resource) && (
          <button type="button" disabled={busy} className="text-action danger-text" onClick={() => onRemove(row)}>
            Xóa
          </button>
        )}
      </>
    );
  }

  function renderCell(row, column) {
    if (resource === "classes" && column.key === "name") {
      return (
        <button
          type="button"
          className="text-action class-detail-link"
          disabled={busy}
          aria-label={`Xem chi tiết lớp ${row.name}`}
          onClick={() => onViewClass(row)}
        >
          {row.name}
        </button>
      );
    }
    if (resource === "classes" && column.key === "student_count") {
      return `${show(row, column.key)} học sinh`;
    }
    if (column.key === "status" || column.key === "is_active") {
      const active = column.key === "status" ? row.status === "ACTIVE" : row.is_active;
      return <span className={`status-pill ${active ? "is-active" : "is-inactive"}`}>{show(row, column.key)}</span>;
    }
    return show(row, column.key);
  }

  return (
    <DataTable
      caption={`Danh sách ${titles[resource]}`}
      columns={columns}
      rows={rows}
      renderCell={renderCell}
      renderActions={resource === "classes" ? undefined : renderActions}
      className="resource-table"
    />
  );
}
