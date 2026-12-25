import Dialog from "../../components/Dialog.jsx";
import ImportWarnings from "./ImportWarnings.jsx";
import { show } from "../../lib/format.js";
import { staticChoices } from "../../lib/schema.js";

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

export default function StudentImportDialog({
  preview,
  busy,
  progress,
  onGradeLevelChange,
  onClose,
  onSubmit,
}) {
  if (!preview) return null;
  const { fileName, fresh, gradeLevel, totalRows, duplicates, existingCount, invalidRows, warnings, skippedSheets, sheetsUsed } = preview;
  const gradedCount = fresh.filter((student) => student.grade_from_file).length;
  const previewRows = fresh.slice(0, MAX_PREVIEW_ROWS);

  return (
    <Dialog
      title="Nhập học sinh từ Excel"
      description={`File “${fileName}” · đọc từ ${sheetsUsed.length} sheet: ${sheetsUsed.join(", ") || "—"}.`}
      initialFocusSelector="select"
      busy={busy}
      onClose={onClose}
      className="import-dialog"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <dl className="import-summary">
          <div>
            <dt>Dòng học sinh trong file</dt>
            <dd>{totalRows}</dd>
          </div>
          <div>
            <dt>Sẽ nhập mới</dt>
            <dd>{fresh.length}</dd>
          </div>
          <div>
            <dt>Trùng trong file</dt>
            <dd>{duplicates.length}</dd>
          </div>
          <div>
            <dt>Đã có trong sổ</dt>
            <dd>{existingCount}</dd>
          </div>
          <div>
            <dt>Dòng lỗi</dt>
            <dd>{invalidRows.length}</dd>
          </div>
        </dl>

        <label className="assignment-field import-grade">
          Khối lớp áp dụng cho học sinh nhập mới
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
        {gradedCount > 0 && (
          <p className="muted import-note">{gradedCount} học sinh đã ghi khối trong file nên giữ khối đó.</p>
        )}

        {fresh.length ? (
          <>
            <h3 className="import-preview-title">
              Xem trước {previewRows.length}/{fresh.length} học sinh sẽ nhập
            </h3>
            <div className="table-scroll import-preview-table">
              <table className="resource-table">
                <caption className="sr-only">Học sinh sẽ được nhập từ file Excel</caption>
                <thead>
                  <tr>
                    <th scope="col">Họ tên</th>
                    <th scope="col">Khối</th>
                    <th scope="col">Ngày sinh</th>
                    <th scope="col">Giới tính</th>
                    <th scope="col">Lớp</th>
                    <th scope="col">Trường THCS</th>
                    <th scope="col">Địa chỉ</th>
                    <th scope="col">Họ tên bố/mẹ</th>
                    <th scope="col">Điện thoại</th>
                    <th scope="col">Đăng ký học</th>
                    <th scope="col">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((student, index) => (
                    <tr key={`${student.full_name}-${index}`}>
                      <td data-label="Họ tên">{student.full_name}</td>
                      <td data-label="Khối">{student.grade_from_file ? student.grade_level : gradeLevel}</td>
                      <td data-label="Ngày sinh">{show(student, "date_of_birth")}</td>
                      <td data-label="Giới tính">{student.gender || "—"}</td>
                      <td data-label="Lớp">{student.school_class || "—"}</td>
                      <td data-label="Trường THCS">{student.school_name || "—"}</td>
                      <td data-label="Địa chỉ">{student.address || "—"}</td>
                      <td data-label="Họ tên bố/mẹ">{student.parent_name || "—"}</td>
                      <td data-label="Điện thoại">{student.contact_phone || "—"}</td>
                      <td data-label="Đăng ký học">{student.registered_subjects || "—"}</td>
                      <td data-label="Ghi chú">{student.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="notice" role="status">
            Không còn học sinh mới để nhập: tất cả dòng hợp lệ đã có trong sổ hoặc bị trùng.
          </div>
        )}

        <ImportWarnings warnings={warnings} open />
        {duplicates.length > 0 && (
          <details className="import-details">
            <summary>Bỏ qua {duplicates.length} dòng trùng học sinh trong file</summary>
            {detailList(duplicates, (item) => `${item.full_name} — ${item.sheet} (giữ dòng ở ${item.firstSheet})`)}
          </details>
        )}
        {existingCount > 0 && (
          <p className="muted import-note">Bỏ qua {existingCount} học sinh đã có trong sổ (so khớp theo họ tên, ngày sinh và số điện thoại).</p>
        )}
        {invalidRows.length > 0 && (
          <details className="import-details">
            <summary>Bỏ qua {invalidRows.length} dòng lỗi</summary>
            {detailList(invalidRows, (item) => `${item.sheet} · dòng ${item.rowNumber}: ${item.full_name} — ${item.reason}`)}
          </details>
        )}
        {skippedSheets.length > 0 && (
          <details className="import-details">
            <summary>Bỏ qua {skippedSheets.length} sheet không phải danh sách học sinh</summary>
            {detailList(skippedSheets, (item) => `${item.name}: ${item.reason}`)}
          </details>
        )}

        {progress && (
          <p className="muted" role="status">
            Đang nhập {progress.done}/{progress.total} học sinh…
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button disabled={busy || !fresh.length}>
            {busy
              ? progress
                ? `Đang nhập ${progress.done}/${progress.total}…`
                : "Đang nhập…"
              : `Nhập ${fresh.length} học sinh`}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
