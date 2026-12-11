import { show } from "../../lib/format.js";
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
  onViewStudents,
  onViewClass,
  onLeave,
  onToggle,
  onRemove,
}) {
  const columns = schema.cols.map(([key, label]) => ({ key, label, numeric: numericColumns.has(key) }));

  function renderActions(row) {
    return (
      <>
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
      return (
        <button
          type="button"
          className="text-action class-student-count"
          disabled={busy}
          aria-label={`${show(row, column.key)} học sinh · Xem học sinh lớp ${row.name}`}
          onClick={() => onViewStudents(row)}
        >
          {show(row, column.key)} học sinh
        </button>
      );
    }
    return show(row, column.key);
  }

  return (
    <DataTable
      caption={`Danh sách ${titles[resource]}`}
      columns={columns}
      rows={rows}
      renderCell={renderCell}
      renderActions={renderActions}
      className="resource-table"
    />
  );
}
