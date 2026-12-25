import { rules } from "../../../../shared/validation.js";
import Dialog from "../../components/Dialog.jsx";
import ImportWarnings from "./ImportWarnings.jsx";
import { show } from "../../lib/format.js";
import { staticChoices } from "../../lib/schema.js";
import { studentNameKey } from "./excelImport.js";

const MAX_PREVIEW_ROWS = 30;
const MAX_DETAIL_ROWS = 20;
// Khối THCS (6–9) đúng theo ràng buộc của API và cơ sở dữ liệu.
const GRADES = staticChoices.gradeLevel;

function detailList(items, render) {
  return (
    <ul>
      {items.slice(0, MAX_DETAIL_ROWS).map((item, index) => (
        <li key={index}>{render(item)}</li>
      ))}
      {items.length > MAX_DETAIL_ROWS && <li>… và {items.length - MAX_DETAIL_ROWS} mục khác</li>}
    </ul>
  );
}

function countReusableProfiles(students, gradeLevel, existingStudents) {
  const reusable = new Set();
  for (const student of existingStudents || []) {
    if (student.status !== "ACTIVE") continue;
    if (student.grade_level !== null && student.grade_level !== undefined && Number(student.grade_level) !== Number(gradeLevel)) {
      continue;
    }
    reusable.add(studentNameKey(student.full_name));
  }
  return students.filter((student) => reusable.has(studentNameKey(student.full_name))).length;
}

export default function ClassImportDialog({
  preview,
  busy,
  onSelectSheet,
  onNameChange,
  onGradeLevelChange,
  onClose,
  onSubmit,
}) {
  if (!preview) return null;
  const active = preview.classes[preview.selectedIndex] || preview.classes[0];
  if (!active) return null;
  const { fileName, classes, skippedSheets, existingStudents, name, gradeLevel } = preview;
  const { sheet, students, totalRows, duplicates, invalidRows, warnings } = active;
  const previewRows = students.slice(0, MAX_PREVIEW_ROWS);
  const existingCount = countReusableProfiles(students, gradeLevel, existingStudents);
  const canSubmit = students.length > 0 && name.trim().length > 0;

  return (
    <Dialog
      title="Nhập lớp từ Excel"
      description={`File “${fileName}” · ${classes.length} danh sách lớp trong file · đang xem sheet “${sheet}”.`}
      initialFocusSelector="input.import-class-name"
      busy={busy}
      onClose={onClose}
      className="import-dialog"
    >
      <form
        className="import-class-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) onSubmit();
        }}
      >
        {classes.length > 1 ? (
          <label className="assignment-field import-sheet-field">
            Chọn sheet lớp
            <select
              value={String(preview.selectedIndex)}
              disabled={busy}
              onChange={(event) => onSelectSheet(Number(event.target.value))}
            >
              {classes.map((item, index) => (
                <option key={`${item.sheet}-${index}`} value={index}>
                  {item.sheet} ({item.students.length} học sinh)
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="muted import-sheet-note">
            Sheet dữ liệu: <strong>{sheet}</strong>
          </p>
        )}

        <div className="import-class-fields">
          <label className="assignment-field">
            Tên lớp
            <input
              className="import-class-name"
              type="text"
              required
              maxLength={rules.classes.name.max}
              value={name}
              disabled={busy}
              onChange={(event) => onNameChange(event.target.value)}
            />
          </label>
          <label className="assignment-field">
            Khối lớp của lớp
            <select
              value={String(gradeLevel)}
              disabled={busy}
              onChange={(event) => onGradeLevelChange(Number(event.target.value))}
            >
              {GRADES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <dl className="import-summary">
          <div>
            <dt>Dòng học sinh trong sheet</dt>
            <dd>{totalRows}</dd>
          </div>
          <div>
            <dt>Học sinh hợp lệ</dt>
            <dd>{students.length}</dd>
          </div>
          <div>
            <dt>Đã có hồ sơ</dt>
            <dd>{existingCount}</dd>
          </div>
          <div>
            <dt>Trùng trong file</dt>
            <dd>{duplicates.length}</dd>
          </div>
          <div>
            <dt>Dòng lỗi</dt>
            <dd>{invalidRows.length}</dd>
          </div>
        </dl>

        <p className="muted import-note import-class-note">
          Lớp được tạo nếu chưa có. Học sinh đã có hồ sơ đang học cùng khối sẽ được dùng lại và xếp vào lớp;
          học sinh đã ở trong lớp sẽ không bị xếp trùng.
        </p>

        {students.length ? (
          <>
            <h3 className="import-preview-title">
              Xem trước {previewRows.length}/{students.length} học sinh sẽ nhập vào lớp
            </h3>
            <div className="table-scroll import-preview-table">
              <table className="resource-table">
                <caption className="sr-only">Học sinh sẽ được nhập vào lớp từ file Excel</caption>
                <thead>
                  <tr>
                    <th scope="col">Họ tên</th>
                    <th scope="col">Tên gọi</th>
                    <th scope="col">Giới tính</th>
                    <th scope="col">Ngày sinh</th>
                    <th scope="col">Lớp</th>
                    <th scope="col">Trường THCS</th>
                    <th scope="col">Họ tên bố/mẹ</th>
                    <th scope="col">Điện thoại</th>
                    <th scope="col">Đăng ký học</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((student, index) => (
                    <tr key={`${student.full_name}-${index}`}>
                      <td data-label="Họ tên">{student.full_name}</td>
                      <td data-label="Tên gọi">{student.call_name || "—"}</td>
                      <td data-label="Giới tính">{student.gender || "—"}</td>
                      <td data-label="Ngày sinh">{show(student, "date_of_birth")}</td>
                      <td data-label="Lớp">{student.school_class || "—"}</td>
                      <td data-label="Trường THCS">{student.school_name || "—"}</td>
                      <td data-label="Họ tên bố/mẹ">{student.parent_name || "—"}</td>
                      <td data-label="Điện thoại">{student.contact_phone || "—"}</td>
                      <td data-label="Đăng ký học">{student.registered_subjects || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="notice" role="status">
            Sheet này không có học sinh hợp lệ để nhập vào lớp.
          </div>
        )}

        <ImportWarnings warnings={warnings} open />
        {duplicates.length > 0 && (
          <details className="import-details">
            <summary>Bỏ qua {duplicates.length} dòng trùng họ tên trong sheet</summary>
            {detailList(duplicates, (item) => `${item.full_name} — dòng ${item.rowNumber} (giữ dòng ${item.firstRowNumber})`)}
          </details>
        )}
        {invalidRows.length > 0 && (
          <details className="import-details">
            <summary>Bỏ qua {invalidRows.length} dòng lỗi</summary>
            {detailList(invalidRows, (item) => `${item.sheet} · dòng ${item.rowNumber}: ${item.full_name} — ${item.reason}`)}
          </details>
        )}
        {skippedSheets.length > 0 && (
          <details className="import-details">
            <summary>Bỏ qua {skippedSheets.length} sheet không phải danh sách lớp</summary>
            {detailList(skippedSheets, (item) => `${item.name}: ${item.reason}`)}
          </details>
        )}

        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button disabled={busy || !canSubmit}>
            {busy ? "Đang nhập…" : `Nhập lớp và ${students.length} học sinh`}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
