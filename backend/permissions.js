export function isAdmin(user) {
  return user?.role === "ADMIN";
}

export async function teacherHasClass(db, teacherId, classId) {
  const result = await db.query("SELECT 1 FROM class_teachers WHERE teacher_id = $1 AND class_id = $2", [teacherId, classId]);
  return result.rows.length > 0;
}

export async function teacherCanAccessStudent(db, teacherId, studentId) {
  const result = await db.query(`SELECT 1 FROM enrollments e JOIN class_teachers ct ON ct.class_id = e.class_id
    WHERE e.student_id = $1 AND e.status = 'ACTIVE' AND ct.teacher_id = $2 LIMIT 1`, [studentId, teacherId]);
  return result.rows.length > 0;
}

export async function requireAssignedClass(db, req, res, classId) {
  if (req.user.role === "TEACHER" && !await teacherHasClass(db, req.user.id, classId)) {
    res.status(403).json({ error: "Bạn không được phân công lớp này." });
    return false;
  }
  return true;
}
