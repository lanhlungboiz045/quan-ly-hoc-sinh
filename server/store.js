const clean = (value) => typeof value === "string" ? value.trim() : "";
const userColumns = "id, username, display_name, role, is_active, created_at, updated_at";
const normalizeSearch = (value) => clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLocaleLowerCase("vi");
const validDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(value + "T00:00:00.000Z");
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
};

function activeStatus(due, paid) {
  return paid === 0 ? "UNPAID" : paid >= due ? "PAID" : "PARTIAL";
}

export function createStore(db) {
  const tx = (work) => db.transaction(work);
  const getUser = (id) => db.prepare(`SELECT ${userColumns} FROM users WHERE id = ?`).get(id);
  return {
    getUser,
    findUserByUsername(username) {
      return db.prepare("SELECT * FROM users WHERE username = ? COLLATE NOCASE").get(clean(username));
    },
    listUsers() {
      return db.prepare(`SELECT ${userColumns} FROM users ORDER BY role, display_name, id`).all();
    },
    createUser({ username, displayName, passwordHash, passwordSalt, role }) {
      const result = db.prepare("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES (?, ?, ?, ?, ?)").run(clean(username), clean(displayName), passwordHash, passwordSalt, role);
      return getUser(result.lastInsertRowid);
    },
    updateTeacher(id, { username, displayName, passwordHash, passwordSalt }) {
      const existing = db.prepare("SELECT role FROM users WHERE id = ?").get(id);
      if (!existing) return undefined;
      if (existing.role !== "TEACHER") throw new Error("Không thể thay đổi vai trò tài khoản.");
      db.prepare(`UPDATE users SET username = ?, display_name = ?,
        password_hash = COALESCE(?, password_hash), password_salt = COALESCE(?, password_salt), updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
        .run(clean(username), clean(displayName), passwordHash || null, passwordSalt || null, id);
      if (passwordHash) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
      return getUser(id);
    },
    updateUserRole() {
      throw new Error("Không thể thay đổi vai trò tài khoản.");
    },
    setUserActive(id, active) {
      return tx(() => {
        const user = db.prepare("SELECT role, is_active FROM users WHERE id = ?").get(id);
        if (!user) return undefined;
        if (!active && user.role === "ADMIN" && user.is_active) {
          const count = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN' AND is_active = 1").get().count;
          if (count <= 1) throw new Error("Không thể khóa quản trị viên đang hoạt động cuối cùng.");
        }
        db.prepare("UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(active ? 1 : 0, id);
        if (!active) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
        return getUser(id);
      })();
    },
    resetPassword(id, { passwordHash, passwordSalt }) {
      const result = db.prepare("UPDATE users SET password_hash = ?, password_salt = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND role = 'TEACHER'").run(passwordHash, passwordSalt, id);
      if (result.changes) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
      return result.changes ? getUser(id) : undefined;
    },
    revokeUserSessions(id) {
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
    },
    revokeSessionTokenHash(tokenHash) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    },
    listClasses({ includeInactive = false } = {}) {
      return db.prepare(`SELECT classes.*, COALESCE(json_group_array(json_object('id', users.id, 'display_name', users.display_name)) FILTER (WHERE users.id IS NOT NULL), '[]') AS teachers_json
        FROM classes LEFT JOIN class_teachers ON class_teachers.class_id = classes.id LEFT JOIN users ON users.id = class_teachers.teacher_id
        ${includeInactive ? "" : "WHERE classes.is_active = 1"} GROUP BY classes.id ORDER BY classes.name`).all().map((row) => ({ ...row, teachers: JSON.parse(row.teachers_json) }));
    },
    createClass({ name, description = "", monthlyFeeVnd = 0 }) {
      const result = db.prepare("INSERT INTO classes(name, description, monthly_fee_vnd) VALUES (?, ?, ?)").run(clean(name), clean(description), monthlyFeeVnd);
      return db.prepare("SELECT * FROM classes WHERE id = ?").get(result.lastInsertRowid);
    },
    updateClass(id, { name, description = "", monthlyFeeVnd = 0, isActive = true }) {
      const result = db.prepare("UPDATE classes SET name = ?, description = ?, monthly_fee_vnd = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(clean(name), clean(description), monthlyFeeVnd, isActive ? 1 : 0, id);
      return result.changes ? db.prepare("SELECT * FROM classes WHERE id = ?").get(id) : undefined;
    },
    assignTeachers(classId, teacherIds) {
      return tx(() => {
        if (!db.prepare("SELECT 1 FROM classes WHERE id = ?").get(classId)) throw new Error("Không tìm thấy lớp học.");
        const uniqueIds = [...new Set(teacherIds.map(Number))];
        for (const id of uniqueIds) {
          const teacher = db.prepare("SELECT role, is_active FROM users WHERE id = ?").get(id);
          if (!teacher || teacher.role !== "TEACHER" || !teacher.is_active) throw new Error("Chỉ có thể gán giáo viên đang hoạt động.");
        }
        db.prepare("DELETE FROM class_teachers WHERE class_id = ?").run(classId);
        const insert = db.prepare("INSERT INTO class_teachers(class_id, teacher_id) VALUES (?, ?)");
        for (const id of uniqueIds) insert.run(classId, id);
        return uniqueIds;
      })();
    },
    listStudents({ query = "", classId, teacherId, includeInactive = false } = {}) {
      const params = [];
      const conditions = [];
      if (!includeInactive) conditions.push("students.status = 'ACTIVE'");
      if (classId) { conditions.push("EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = students.id AND e.class_id = ? AND e.status = 'ACTIVE')"); params.push(classId); }
      if (teacherId) { conditions.push("EXISTS (SELECT 1 FROM enrollments e JOIN class_teachers ct ON ct.class_id = e.class_id WHERE e.student_id = students.id AND e.status = 'ACTIVE' AND ct.teacher_id = ?)"); params.push(teacherId); }
      const rows = db.prepare(`SELECT students.* FROM students ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""} ORDER BY full_name, id`).all(...params);
      const classes = db.prepare("SELECT c.id, c.name FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = ? AND e.status = 'ACTIVE' ORDER BY c.name");
      const normalizedQuery = normalizeSearch(query);
      const matches = normalizedQuery ? rows.filter((student) => normalizeSearch(student.full_name).includes(normalizedQuery) || clean(student.contact_phone).includes(clean(query))) : rows;
      return matches.map((student) => ({ ...student, classes: classes.all(student.id) }));
    },
    getStudent(id) {
      const student = db.prepare("SELECT * FROM students WHERE id = ?").get(id);
      return student && { ...student, classes: db.prepare("SELECT c.id, c.name FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = ? AND e.status = 'ACTIVE' ORDER BY c.name").all(id) };
    },
    createStudent(data) {
      const result = db.prepare("INSERT INTO students(full_name, date_of_birth, contact_phone, address, notes) VALUES (?, ?, ?, ?, ?)").run(clean(data.full_name), clean(data.date_of_birth), clean(data.contact_phone), clean(data.address), clean(data.notes));
      return this.getStudent(result.lastInsertRowid);
    },
    updateStudent(id, data) {
      const result = data.status === undefined
        ? db.prepare("UPDATE students SET full_name = ?, date_of_birth = ?, contact_phone = ?, address = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(clean(data.full_name), clean(data.date_of_birth), clean(data.contact_phone), clean(data.address), clean(data.notes), id)
        : db.prepare("UPDATE students SET full_name = ?, date_of_birth = ?, contact_phone = ?, address = ?, notes = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(clean(data.full_name), clean(data.date_of_birth), clean(data.contact_phone), clean(data.address), clean(data.notes), data.status, id);
      return result.changes ? this.getStudent(id) : undefined;
    },
    setStudentStatus(id, status) {
      const result = db.prepare("UPDATE students SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(status, id);
      return result.changes ? this.getStudent(id) : undefined;
    },
    deleteStudent(id) {
      return db.prepare("DELETE FROM students WHERE id = ?").run(id).changes > 0;
    },
    listEnrollments({ classId, studentId } = {}) {
      const conditions = [];
      const params = [];
      if (classId) { conditions.push("e.class_id = ?"); params.push(classId); }
      if (studentId) { conditions.push("e.student_id = ?"); params.push(studentId); }
      return db.prepare(`SELECT e.*, s.full_name, c.name AS class_name FROM enrollments e JOIN students s ON s.id = e.student_id JOIN classes c ON c.id = e.class_id ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""} ORDER BY e.joined_on DESC, e.id DESC`).all(...params);
    },
    createEnrollment({ classId, studentId, joinedOn }) {
      if (!validDate(joinedOn)) throw new Error("Ngày nhập học không hợp lệ.");
      const student = db.prepare("SELECT status FROM students WHERE id = ?").get(studentId);
      const classRow = db.prepare("SELECT is_active FROM classes WHERE id = ?").get(classId);
      if (!student || student.status !== "ACTIVE") throw new Error("Chỉ xếp lớp cho học sinh đang học.");
      if (!classRow || !classRow.is_active) throw new Error("Chỉ xếp lớp vào lớp đang hoạt động.");
      const result = db.prepare("INSERT INTO enrollments(class_id, student_id, joined_on) VALUES (?, ?, ?)").run(classId, studentId, joinedOn);
      return db.prepare("SELECT * FROM enrollments WHERE id = ?").get(result.lastInsertRowid);
    },
    leaveEnrollment(id, leftOn) {
      if (!validDate(leftOn)) throw new Error("Ngày rút lớp không hợp lệ.");
      const result = db.prepare("UPDATE enrollments SET status = 'INACTIVE', left_on = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'ACTIVE'").run(leftOn, id);
      return result.changes ? db.prepare("SELECT * FROM enrollments WHERE id = ?").get(id) : undefined;
    },
    listSchedules({ classId, teacherId } = {}) {
      const where = [];
      const params = [];
      if (classId) { where.push("schedules.class_id = ?"); params.push(classId); }
      if (teacherId) { where.push("EXISTS (SELECT 1 FROM class_teachers ct WHERE ct.class_id = schedules.class_id AND ct.teacher_id = ?)"); params.push(teacherId); }
      return db.prepare(`SELECT schedules.*, classes.name AS class_name FROM schedules JOIN classes ON classes.id = schedules.class_id ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY starts_at DESC`).all(...params);
    },
    getSchedule(id) {
      return db.prepare("SELECT * FROM schedules WHERE id = ?").get(id);
    },
    createSchedule(data, createdBy) {
      const result = db.prepare("INSERT INTO schedules(class_id, starts_at, ends_at, location, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)").run(data.class_id, data.starts_at, data.ends_at, clean(data.location), clean(data.notes), createdBy);
      return this.getSchedule(result.lastInsertRowid);
    },
    updateSchedule(id, data) {
      const result = db.prepare("UPDATE schedules SET class_id = ?, starts_at = ?, ends_at = ?, location = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(data.class_id, data.starts_at, data.ends_at, clean(data.location), clean(data.notes), id);
      return result.changes ? this.getSchedule(id) : undefined;
    },
    deleteSchedule(id) {
      return db.prepare("DELETE FROM schedules WHERE id = ?").run(id).changes > 0;
    },
    listAttendance({ scheduleId } = {}) {
      const rows = db.prepare(`SELECT a.*, e.student_id, s.full_name FROM attendance_records a JOIN enrollments e ON e.id = a.enrollment_id JOIN students s ON s.id = e.student_id ${scheduleId ? "WHERE a.schedule_id = ?" : ""} ORDER BY s.full_name`).all(...(scheduleId ? [scheduleId] : []));
      return rows;
    },
    saveAttendance({ scheduleId, enrollmentId, status, note = "" }) {
      const schedule = db.prepare("SELECT class_id, date(starts_at) AS session_date FROM schedules WHERE id = ?").get(scheduleId);
      const enrollment = db.prepare("SELECT class_id, joined_on, left_on FROM enrollments WHERE id = ?").get(enrollmentId);
      if (!schedule || !enrollment || schedule.class_id !== enrollment.class_id || enrollment.joined_on > schedule.session_date || (enrollment.left_on && enrollment.left_on < schedule.session_date)) {
        throw new Error("Học sinh không thuộc lớp hoặc chưa/không còn theo học vào ngày buổi học.");
      }
      db.prepare(`INSERT INTO attendance_records(schedule_id, enrollment_id, status, note) VALUES (?, ?, ?, ?)
        ON CONFLICT(schedule_id, enrollment_id) DO UPDATE SET status = excluded.status, note = excluded.note, recorded_at = CURRENT_TIMESTAMP`)
        .run(scheduleId, enrollmentId, status, clean(note));
      return db.prepare("SELECT * FROM attendance_records WHERE schedule_id = ? AND enrollment_id = ?").get(scheduleId, enrollmentId);
    },
    deleteAttendance(id) {
      return db.prepare("DELETE FROM attendance_records WHERE id = ?").run(id).changes > 0;
    },
    listGrades({ enrollmentId } = {}) {
      return db.prepare(`SELECT grades.*, students.full_name, classes.name AS class_name FROM grades JOIN enrollments ON enrollments.id = grades.enrollment_id JOIN students ON students.id = enrollments.student_id JOIN classes ON classes.id = enrollments.class_id ${enrollmentId ? "WHERE enrollment_id = ?" : ""} ORDER BY assessed_at DESC`).all(...(enrollmentId ? [enrollmentId] : []));
    },
    saveGrade(id, data) {
      if (id) {
        const result = db.prepare("UPDATE grades SET enrollment_id = ?, title = ?, score = ?, max_score = ?, assessed_at = ?, note = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(data.enrollment_id, clean(data.title), data.score, data.max_score, data.assessed_at, clean(data.note), id);
        return result.changes ? db.prepare("SELECT * FROM grades WHERE id = ?").get(id) : undefined;
      }
      const result = db.prepare("INSERT INTO grades(enrollment_id, title, score, max_score, assessed_at, note) VALUES (?, ?, ?, ?, ?, ?)").run(data.enrollment_id, clean(data.title), data.score, data.max_score, data.assessed_at, clean(data.note));
      return db.prepare("SELECT * FROM grades WHERE id = ?").get(result.lastInsertRowid);
    },
    deleteGrade(id) { return db.prepare("DELETE FROM grades WHERE id = ?").run(id).changes > 0; },
    listPayments({ enrollmentId, month } = {}) {
      const where = [];
      const params = [];
      if (enrollmentId) { where.push("payments.enrollment_id = ?"); params.push(enrollmentId); }
      if (month) { where.push("billing_month = ?"); params.push(month); }
      return db.prepare(`SELECT payments.*, students.full_name, classes.name AS class_name FROM payments JOIN enrollments ON enrollments.id = payments.enrollment_id JOIN students ON students.id = enrollments.student_id JOIN classes ON classes.id = enrollments.class_id ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY billing_month DESC, students.full_name`).all(...params);
    },
    savePayment(id, data) {
      const status = activeStatus(data.due_amount_vnd, data.paid_amount_vnd);
      if (id) {
        const result = db.prepare("UPDATE payments SET enrollment_id = ?, billing_month = ?, due_amount_vnd = ?, paid_amount_vnd = ?, status = ?, paid_at = ?, note = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(data.enrollment_id, data.billing_month, data.due_amount_vnd, data.paid_amount_vnd, status, data.paid_amount_vnd ? (data.paid_at || new Date().toISOString()) : null, clean(data.note), id);
        return result.changes ? db.prepare("SELECT * FROM payments WHERE id = ?").get(id) : undefined;
      }
      const result = db.prepare("INSERT INTO payments(enrollment_id, billing_month, due_amount_vnd, paid_amount_vnd, status, paid_at, note) VALUES (?, ?, ?, ?, ?, ?, ?)").run(data.enrollment_id, data.billing_month, data.due_amount_vnd, data.paid_amount_vnd, status, data.paid_amount_vnd ? (data.paid_at || new Date().toISOString()) : null, clean(data.note));
      return db.prepare("SELECT * FROM payments WHERE id = ?").get(result.lastInsertRowid);
    },
    deletePayment(id) { return db.prepare("DELETE FROM payments WHERE id = ?").run(id).changes > 0; },
    reportOverview(month) {
      const start = `${month}-01`;
      const end = `${month}-31T23:59:59.999Z`;
      const attendance = db.prepare(`SELECT SUM(CASE WHEN a.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN a.status != 'EXCUSED' THEN 1 ELSE 0 END) AS eligible FROM attendance_records a JOIN schedules s ON s.id = a.schedule_id WHERE s.starts_at >= ? AND s.starts_at <= ?`).get(start, end);
      const grades = db.prepare(`SELECT SUM(g.score) AS score, SUM(g.max_score) AS max_score FROM grades g WHERE g.assessed_at >= ? AND g.assessed_at <= ?`).get(start, end);
      const payments = db.prepare("SELECT COALESCE(SUM(paid_amount_vnd),0) AS collected, COALESCE(SUM(due_amount_vnd - paid_amount_vnd),0) AS outstanding FROM payments WHERE billing_month = ?").get(month);
      return {
        activeStudents: db.prepare("SELECT COUNT(*) AS count FROM students WHERE status = 'ACTIVE'").get().count,
        activeClasses: db.prepare("SELECT COUNT(*) AS count FROM classes WHERE is_active = 1").get().count,
        attendanceRate: attendance.eligible ? attendance.present / attendance.eligible : 0,
        averageScore: grades.max_score ? grades.score / grades.max_score : 0,
        collectedVnd: payments.collected,
        outstandingVnd: payments.outstanding,
      };
    },
  };
}
