export function isAdmin(user) {
  return user?.role === "ADMIN";
}

export function teacherHasClass(db, teacherId, classId) {
  return Boolean(db.prepare("SELECT 1 FROM class_teachers WHERE teacher_id = ? AND class_id = ?").get(teacherId, classId));
}

export function teacherCanAccessStudent(db, teacherId, studentId) {
  return Boolean(db.prepare(`SELECT 1 FROM enrollments e JOIN class_teachers ct ON ct.class_id = e.class_id
    WHERE e.student_id = ? AND e.status = 'ACTIVE' AND ct.teacher_id = ? LIMIT 1`).get(studentId, teacherId));
}

export function requireAssignedClass(db, req, res, classId) {
  if (req.user.role === "TEACHER" && !teacherHasClass(db, req.user.id, classId)) {
    res.status(403).json({ error: "Bạn không được phân công lớp này." });
    return false;
  }
  return true;
}
