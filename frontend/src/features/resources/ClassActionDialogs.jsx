import Dialog from "../../components/Dialog.jsx";

export function EnrollmentDialog({ target, students, studentIds, busy, onStudentToggle, onClose, onSubmit }) {
  if (!target) return null;
  return (
    <Dialog
      title={`Xếp vào ${target.name}`}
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
