export const ATTENDANCE_STATUSES = ["PRESENT", "LATE", "EXCUSED", "ABSENT"];

// Các buổi của cùng một lớp, sắp theo thời gian — dùng cho "Buổi trước/Sau"
// để điều hướng không nhảy sang lớp khác.
export function schedulesOfClass(schedules, classId) {
  return [...(schedules || [])]
    .filter((schedule) => String(schedule.class_id) === String(classId))
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
}

// Buổi nghỉ không điểm danh nên không cho chọn, trừ buổi đang mở.
export function selectableSchedules(schedules, openId) {
  return (schedules || []).filter((schedule) => !schedule.cancelled_at || String(schedule.id) === String(openId));
}

// Gộp buổi học theo lớp để hộp chọn hiện nhóm rõ ràng: người dùng vẫn chuyển
// được sang lớp khác, nhưng "Buổi trước/Sau" chỉ đi trong lớp đang chọn.
export function groupSchedulesByClass(schedules) {
  const groups = new Map();
  for (const schedule of schedules || []) {
    const key = String(schedule.class_id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(schedule);
  }
  return [...groups.entries()]
    .map(([classId, items]) => ({
      classId,
      className: items[0].class_name || `#${classId}`,
      items: items.sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at))),
    }))
    .sort((a, b) => a.className.localeCompare(b.className));
}

// Giữ thông tin học sinh/roster, chỉ ghép trạng thái và id điểm danh từ response PUT.
export function mergeAttendanceRecords(session, records = []) {
  if (!session) return session;
  const byEnrollment = new Map(records.map((row) => [String(row.enrollment_id), row]));
  return {
    ...session,
    roster: session.roster.map((row) => {
      const saved = byEnrollment.get(String(row.enrollment_id));
      return saved
        ? { ...row, status: saved.status, note: saved.note || "", attendance_id: saved.id ?? row.attendance_id }
        : row;
    }),
  };
}

export function draftFromRoster(roster = []) {
  return Object.fromEntries(
    roster.map((row) => [row.enrollment_id, { status: row.status || "", note: row.note || "" }]),
  );
}

export function setStatus(draft, enrollmentId, status) {
  return { ...draft, [enrollmentId]: { status, note: draft[enrollmentId]?.note || "" } };
}

export function setNote(draft, enrollmentId, note) {
  return { ...draft, [enrollmentId]: { status: draft[enrollmentId]?.status || "", note } };
}

export function markAll(roster = [], draft = {}, status = "PRESENT") {
  return Object.fromEntries(
    roster.map((row) => [row.enrollment_id, { status, note: draft[row.enrollment_id]?.note || "" }]),
  );
}

export function countMarked(draft = {}) {
  return Object.values(draft).filter((entry) => ATTENDANCE_STATUSES.includes(entry.status)).length;
}

export function buildRecords(draft = {}) {
  return Object.entries(draft)
    .filter(([, entry]) => ATTENDANCE_STATUSES.includes(entry.status))
    .map(([enrollmentId, entry]) => ({
      enrollment_id: Number(enrollmentId),
      status: entry.status,
      note: entry.note || "",
    }));
}
