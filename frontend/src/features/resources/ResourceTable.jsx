import { show } from "../../lib/format.js";
import { titles } from "../../lib/nav.js";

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
  onLeave,
  onToggle,
  onRemove,
}) {
  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">Danh sách {titles[resource]}</caption>
        <thead>
          <tr>
            {schema.cols.map(([key, name]) => (
              <th scope="col" key={key}>
                {name}
              </th>
            ))}
            <th scope="col">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {schema.cols.map(([key]) => (
                <td key={key}>
                  {resource === "classes" && key === "student_count" ? (
                    <button
                      type="button"
                      className="text-action class-student-count"
                      disabled={busy}
                      aria-label={`${show(row, key)} học sinh · Xem học sinh lớp ${row.name}`}
                      onClick={() => onViewStudents(row)}
                    >
                      {show(row, key)} học sinh
                    </button>
                  ) : (
                    show(row, key)
                  )}
                </td>
              ))}
              <td className="row-actions">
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
                  <button
                    type="button"
                    disabled={busy}
                    className="text-action danger-text"
                    onClick={() => onRemove(row)}
                  >
                    Xóa
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
