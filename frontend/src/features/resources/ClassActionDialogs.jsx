import { useQuery } from "@tanstack/react-query";
import { listStudents } from "../../api.js";
import { keys } from "../../lib/queries.js";
import { printDocument } from "../../lib/print.js";
import Dialog from "../../components/Dialog.jsx";
import { TableSkeleton } from "../../components/LoadingSkeleton.jsx";

export function ClassStudentsDialog({ target, onClose }) {
  const rosterQuery = useQuery({
    queryKey: keys.students("", target.id),
    queryFn: () => listStudents("", target.id),
  });
  // Admin có thể xem cả học sinh đã nghỉ; sĩ số lớp chỉ tính người đang học.
  const students = (rosterQuery.data || []).filter((student) => student.status === "ACTIVE");
  return (
    <Dialog
      title={`Học sinh lớp ${target.name}`}
      description={
        rosterQuery.data && !rosterQuery.isFetching
          ? `${students.length} học sinh đang học. Không tính học sinh đã nghỉ hoặc đã rút khỏi lớp.`
          : "Danh sách học sinh đang học trong lớp, không tính học sinh đã nghỉ hoặc đã rút lớp."
      }
      onClose={onClose}
      className="class-students-dialog"
    >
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
          <p>Dùng “Xếp học sinh” ở màn Lớp học để thêm học sinh vào lớp.</p>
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
    </Dialog>
  );
}

export function EnrollmentDialog({ target, students, studentId, busy, onStudentChange, onClose, onSubmit }) {
  if (!target) return null;
  return (
    <Dialog
      title={`Xếp vào ${target.name}`}
      eyebrow="Sổ lớp · Xếp học sinh"
      description="Chọn học sinh đang theo học để tạo đợt ghi danh mới."
      initialFocusSelector="select"
      busy={busy}
      onClose={onClose}
      className="assignment-dialog"
    >
      <form onSubmit={onSubmit}>
        <label className="assignment-field">
          Học sinh
          <select required value={studentId} onChange={(event) => onStudentChange(event.target.value)}>
            <option value="">Chọn học sinh…</option>
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.full_name}
                {student.contact_phone ? ` · ${student.contact_phone}` : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button disabled={busy || !studentId}>{busy ? "Đang xếp…" : "Xếp học sinh"}</button>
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
      eyebrow="Sổ lớp · Gán giáo viên"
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
      eyebrow="Sổ lớp · Rút học sinh"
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
