import { useQuery } from "@tanstack/react-query";
import { listStudents } from "../../api.js";
import { formatMoney } from "../../lib/clock.js";
import { show } from "../../lib/format.js";
import { keys } from "../../lib/queries.js";
import { printDocument } from "../../lib/print.js";
import Dialog from "../../components/Dialog.jsx";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";

export function ClassDetailsPanel({ target }) {
  const rosterQuery = useQuery({
    queryKey: keys.students("", target.id),
    queryFn: () => listStudents("", target.id),
  });
  // Admin có thể xem cả học sinh đã nghỉ; sĩ số lớp chỉ tính người đang học.
  const students = (rosterQuery.data || []).filter((student) => student.status === "ACTIVE");
  const studentCount =
    rosterQuery.data && !rosterQuery.isFetching ? students.length : (target.student_count ?? 0);
  return (
    <div className="class-detail-content">
      <dl className="class-detail-grid">
        <div>
          <dt>Mã lớp</dt>
          <dd>{target.id}</dd>
        </div>
        <div>
          <dt>Khối</dt>
          <dd>{show(target, "grade_level")}</dd>
        </div>
        <div>
          <dt>Tình trạng</dt>
          <dd>{target.is_active ? "Đang hoạt động" : "Đã khóa"}</dd>
        </div>
        <div>
          <dt>Học phí tháng</dt>
          <dd>{formatMoney(target.monthly_fee_vnd)}</dd>
        </div>
        <div>
          <dt>Giáo viên phụ trách</dt>
          <dd>{show(target, "teachers")}</dd>
        </div>
        <div>
          <dt>Sĩ số đang học</dt>
          <dd>{studentCount} học sinh</dd>
        </div>
        <div className="class-detail-description">
          <dt>Mô tả</dt>
          <dd>{target.description || "—"}</dd>
        </div>
      </dl>
      <h3 className="class-roster-title">Danh sách học sinh</h3>
      <p className="class-roster-description">
        {rosterQuery.data && !rosterQuery.isFetching
          ? `${students.length} học sinh đang học. Không tính học sinh đã nghỉ hoặc đã rút khỏi lớp.`
          : "Danh sách học sinh đang theo học lớp này."}
      </p>
      {rosterQuery.isPending || rosterQuery.isFetching ? (
        <TableSkeleton columns={3} rows={4} />
      ) : rosterQuery.isError ? (
        <div className="notice error" role="alert">
          Không tải được học sinh của lớp.{" "}
          <button
            type="button"
            className="plain-button"
            disabled={rosterQuery.isFetching}
            onClick={() => rosterQuery.refetch()}
          >
            Thử lại
          </button>
        </div>
      ) : !students.length ? (
        <div className="empty-state">
          <strong>Lớp chưa có học sinh đang học.</strong>
          <p>Dùng “Xếp học sinh” để thêm học sinh vào lớp.</p>
        </div>
      ) : (
        <>
          <div className="table-scroll">
            <table className="resource-table">
            <caption className="sr-only">Học sinh đang học lớp {target.name}</caption>
            <thead>
              <tr>
                <th scope="col">STT</th>
                <th scope="col">Họ tên</th>
                <th scope="col">Liên hệ</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student, index) => (
                <tr key={student.id}>
                  <td data-label="STT">{index + 1}</td>
                  <td data-label="Họ tên">{student.full_name}</td>
                  <td data-label="Liên hệ">{student.contact_phone || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <button type="button" className="plain-button print-action" onClick={() => printDocument("class-roster")}>
            In danh sách lớp
          </button>
        </>
      )}
    </div>
  );
}

export function EnrollmentDialog({ target, students, studentIds, busy, onStudentToggle, onClose, onSubmit }) {
  if (!target) return null;
  return (
    <Dialog
      title={`Xếp vào ${target.name}`}
      eyebrow="EduCore · Xếp học sinh"
      description={target.grade_level ? `Chọn học sinh khối ${target.grade_level} chưa được xếp vào lớp này.` : "Hãy khai báo khối của lớp trước khi xếp học sinh."}
      initialFocusSelector="input[type='checkbox']"
      busy={busy}
      onClose={onClose}
      className="assignment-dialog"
    >
      <form onSubmit={onSubmit}>
        {target.grade_level ? (
          <fieldset className="assignment-field enrollment-student-list">
            <legend>Học sinh ({students.length})</legend>
            {students.length ? students.map((student) => (
              <label key={student.id}>
                <input
                  type="checkbox"
                  checked={studentIds.includes(student.id)}
                  onChange={(event) => onStudentToggle(student.id, event.target.checked)}
                />
                <span>
                  {student.full_name}
                  {student.contact_phone ? ` · ${student.contact_phone}` : ""}
                </span>
              </label>
            )) : <p className="muted">Không còn học sinh khối này chưa được xếp vào lớp.</p>}
          </fieldset>
        ) : (
          <div className="notice error" role="alert">
            Chưa khai báo khối cho lớp này. Sửa thông tin lớp rồi chọn khối trước khi xếp học sinh.
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button disabled={busy || !students.length || !studentIds.length}>
            {busy ? "Đang xếp…" : `Xếp ${studentIds.length || ""} học sinh`.trim()}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function TeacherAssignmentDialog({ target, teachers, assignedTeacherIds, busy, onToggle, onClose, onSubmit }) {
  if (!target) return null;
  return (
    <Dialog
      title={`Gán cho ${target.name}`}
      eyebrow="EduCore · Gán giáo viên"
      description="Chọn giáo viên phụ trách lớp này."
      initialFocusSelector="input[type='checkbox']"
      busy={busy}
      onClose={onClose}
      className="assignment-dialog"
    >
      <form onSubmit={onSubmit}>
        <fieldset className="assignment-field">
          <legend>Giáo viên</legend>
          {teachers
            .filter((item) => item.is_active)
            .map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={assignedTeacherIds.includes(item.id)}
                  onChange={(event) => onToggle(item.id, event.target.checked)}
                />{" "}
                {item.display_name}
              </label>
            ))}
        </fieldset>
        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button disabled={busy}>{busy ? "Đang gán…" : "Lưu phân công"}</button>
        </div>
      </form>
    </Dialog>
  );
}

export function LeaveClassDialog({ target, enrollments, enrollmentId, busy, onEnrollmentChange, onClose, onSubmit }) {
  if (!target) return null;
  return (
    <Dialog
      title={`Rút khỏi ${target.name}`}
      eyebrow="EduCore · Rút học sinh"
      description="Đợt ghi danh được lưu lại để giữ lịch sử học tập."
      initialFocusSelector="select"
      busy={busy}
      onClose={onClose}
      className="assignment-dialog"
    >
      <form onSubmit={onSubmit}>
        <label className="assignment-field">
          Học sinh
          <select required value={enrollmentId} onChange={(event) => onEnrollmentChange(event.target.value)}>
            <option value="">Chọn học sinh…</option>
            {enrollments.map((item) => (
              <option key={item.id} value={item.id}>
                {item.full_name}
              </option>
            ))}
          </select>
        </label>
        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button disabled={busy || !enrollmentId}>{busy ? "Đang rút…" : "Rút khỏi lớp"}</button>
        </div>
      </form>
    </Dialog>
  );
}
