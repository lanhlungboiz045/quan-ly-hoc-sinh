import { isValidDate } from "./dates.js";

const clean = (value) => typeof value === "string" ? value.trim() : "";
const userColumns = "id, username, display_name, role, is_active, created_at, updated_at";
const normalizeSearch = (value) => clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLocaleLowerCase("vi");

function activeStatus(due, paid) {
  return paid === 0 ? "UNPAID" : paid >= due ? "PAID" : "PARTIAL";
}

export function monthRange(endMonth, count = 6) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(endMonth);
  if (!match || !Number.isInteger(count) || count < 1) throw new Error("Khoảng tháng báo cáo không hợp lệ.");
  const endYear = Number(match[1]);
  const endIndex = Number(match[2]) - 1;
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(endYear, endIndex - (count - index - 1), 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export function createStore(db) {
  const tx = (work) => db.transaction(work);
  const getUser = (id) => db.prepare(`SELECT ${userColumns} FROM users WHERE id = ?`).get(id);
  function assertAttendanceEligible(scheduleId, enrollmentId) {
    const schedule = db.prepare("SELECT class_id, date(starts_at) AS session_date FROM schedules WHERE id = ?").get(scheduleId);
    const enrollment = db.prepare("SELECT class_id, joined_on, left_on FROM enrollments WHERE id = ?").get(enrollmentId);
    if (!schedule || !enrollment || schedule.class_id !== enrollment.class_id || enrollment.joined_on > schedule.session_date || (enrollment.left_on && enrollment.left_on < schedule.session_date)) {
      throw new Error("Học sinh không thuộc lớp hoặc chưa/không còn theo học vào ngày buổi học.");
    }
  }
  function createEnrollmentRecord({ classId, studentId, joinedOn }, requireGradeMatch = false) {
    if (!isValidDate(joinedOn)) throw new Error("Ngày nhập học không hợp lệ.");
    const student = db.prepare("SELECT status, grade_level FROM students WHERE id = ?").get(studentId);
    const classRow = db.prepare("SELECT is_active, grade_level FROM classes WHERE id = ?").get(classId);
    if (!student || student.status !== "ACTIVE") throw new Error("Chỉ xếp lớp cho học sinh đang học.");
    if (!classRow || !classRow.is_active) throw new Error("Chỉ xếp lớp vào lớp đang hoạt động.");
    if (requireGradeMatch && (student.grade_level === null || classRow.grade_level === null)) {
      throw new Error("Cần khai báo khối của học sinh và lớp trước khi xếp lớp.");
    }
    if (student.grade_level !== null && classRow.grade_level !== null && student.grade_level !== classRow.grade_level) {
      throw new Error("Chỉ xếp học sinh cùng khối với lớp.");
    }
    const result = db.prepare("INSERT INTO enrollments(class_id, student_id, joined_on) VALUES (?, ?, ?)").run(classId, studentId, joinedOn);
    return db.prepare("SELECT * FROM enrollments WHERE id = ?").get(result.lastInsertRowid);
  }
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
      return db.prepare(`SELECT classes.*,
        (SELECT COUNT(DISTINCT e.student_id) FROM enrollments e JOIN students s ON s.id = e.student_id
          WHERE e.class_id = classes.id AND e.status = 'ACTIVE' AND s.status = 'ACTIVE') AS student_count,
        COALESCE(json_group_array(json_object('id', users.id, 'display_name', users.display_name)) FILTER (WHERE users.id IS NOT NULL), '[]') AS teachers_json
        FROM classes LEFT JOIN class_teachers ON class_teachers.class_id = classes.id LEFT JOIN users ON users.id = class_teachers.teacher_id
        ${includeInactive ? "" : "WHERE classes.is_active = 1"} GROUP BY classes.id ORDER BY classes.name`).all().map((row) => ({ ...row, teachers: JSON.parse(row.teachers_json) }));
    },
    createClass({ name, description = "", monthlyFeeVnd = 0, gradeLevel = null }) {
      const result = db.prepare("INSERT INTO classes(name, description, monthly_fee_vnd, grade_level) VALUES (?, ?, ?, ?)").run(clean(name), clean(description), monthlyFeeVnd, gradeLevel);
      return db.prepare("SELECT * FROM classes WHERE id = ?").get(result.lastInsertRowid);
    },
    updateClass(id, { name, description = "", monthlyFeeVnd = 0, gradeLevel, isActive = true }) {
      const result = db.prepare("UPDATE classes SET name = ?, description = ?, monthly_fee_vnd = ?, grade_level = COALESCE(?, grade_level), is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(clean(name), clean(description), monthlyFeeVnd, gradeLevel ?? null, isActive ? 1 : 0, id);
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
      const result = db.prepare("INSERT INTO students(full_name, date_of_birth, contact_phone, address, notes, grade_level) VALUES (?, ?, ?, ?, ?, ?)").run(clean(data.full_name), clean(data.date_of_birth), clean(data.contact_phone), clean(data.address), clean(data.notes), data.grade_level ?? null);
      return this.getStudent(result.lastInsertRowid);
    },
    updateStudent(id, data) {
      const result = data.status === undefined
        ? db.prepare("UPDATE students SET full_name = ?, date_of_birth = ?, contact_phone = ?, address = ?, notes = ?, grade_level = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(clean(data.full_name), clean(data.date_of_birth), clean(data.contact_phone), clean(data.address), clean(data.notes), data.grade_level ?? null, id)
        : db.prepare("UPDATE students SET full_name = ?, date_of_birth = ?, contact_phone = ?, address = ?, notes = ?, status = ?, grade_level = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(clean(data.full_name), clean(data.date_of_birth), clean(data.contact_phone), clean(data.address), clean(data.notes), data.status, data.grade_level ?? null, id);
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
      return createEnrollmentRecord({ classId, studentId, joinedOn });
    },
    createEnrollments({ classId, studentIds, joinedOn }) {
      return tx(() => [...new Set(studentIds)].map((studentId) =>
        createEnrollmentRecord({ classId, studentId, joinedOn }, true),
      ))();
    },
    leaveEnrollment(id, leftOn) {
      if (!isValidDate(leftOn)) throw new Error("Ngày rút lớp không hợp lệ.");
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
      const rows = db.prepare(`SELECT a.*, e.student_id, s.full_name, c.name AS class_name, sch.starts_at FROM attendance_records a JOIN enrollments e ON e.id = a.enrollment_id JOIN students s ON s.id = e.student_id JOIN schedules sch ON sch.id = a.schedule_id JOIN classes c ON c.id = sch.class_id ${scheduleId ? "WHERE a.schedule_id = ?" : ""} ORDER BY s.full_name`).all(...(scheduleId ? [scheduleId] : []));
      return rows;
    },
    saveAttendance({ scheduleId, enrollmentId, status, note = "" }) {
      assertAttendanceEligible(scheduleId, enrollmentId);
      db.prepare(`INSERT INTO attendance_records(schedule_id, enrollment_id, status, note) VALUES (?, ?, ?, ?)
        ON CONFLICT(schedule_id, enrollment_id) DO UPDATE SET status = excluded.status, note = excluded.note, recorded_at = CURRENT_TIMESTAMP`)
        .run(scheduleId, enrollmentId, status, clean(note));
      return db.prepare("SELECT * FROM attendance_records WHERE schedule_id = ? AND enrollment_id = ?").get(scheduleId, enrollmentId);
    },
    updateAttendance(id, { scheduleId, enrollmentId, status, note = "" }) {
      const existing = db.prepare("SELECT id FROM attendance_records WHERE id = ?").get(id);
      if (!existing) return undefined;
      assertAttendanceEligible(scheduleId, enrollmentId);
      const result = db.prepare("UPDATE attendance_records SET schedule_id = ?, enrollment_id = ?, status = ?, note = ?, recorded_at = CURRENT_TIMESTAMP WHERE id = ?")
        .run(scheduleId, enrollmentId, status, clean(note), id);
      return result.changes ? db.prepare("SELECT * FROM attendance_records WHERE id = ?").get(id) : undefined;
    },
    scheduleHasAttendance(scheduleId) {
      return Boolean(db.prepare("SELECT 1 FROM attendance_records WHERE schedule_id = ? LIMIT 1").get(scheduleId));
    },
    attendanceRoster(scheduleId) {
      const schedule = db.prepare(`SELECT schedules.id, schedules.class_id, schedules.starts_at, schedules.ends_at,
          classes.name AS class_name, date(schedules.starts_at) AS session_date
        FROM schedules JOIN classes ON classes.id = schedules.class_id WHERE schedules.id = ?`).get(scheduleId);
      if (!schedule) return undefined;
      const roster = db.prepare(`SELECT e.id AS enrollment_id, s.id AS student_id, s.full_name, s.contact_phone,
          a.id AS attendance_id, a.status, a.note
        FROM enrollments e
        JOIN students s ON s.id = e.student_id
        LEFT JOIN attendance_records a ON a.schedule_id = ? AND a.enrollment_id = e.id
        WHERE e.class_id = ? AND e.joined_on <= ? AND (e.left_on IS NULL OR e.left_on >= ?)
        ORDER BY s.full_name, s.id`).all(scheduleId, schedule.class_id, schedule.session_date, schedule.session_date);
      return { schedule, roster };
    },
    saveAttendanceSession(scheduleId, records) {
      const schedule = db.prepare("SELECT id FROM schedules WHERE id = ?").get(scheduleId);
      if (!schedule) return undefined;
      return tx(() => {
        const upsert = db.prepare(`INSERT INTO attendance_records(schedule_id, enrollment_id, status, note) VALUES (?, ?, ?, ?)
          ON CONFLICT(schedule_id, enrollment_id) DO UPDATE SET status = excluded.status, note = excluded.note, recorded_at = CURRENT_TIMESTAMP`);
        for (const record of records) {
          assertAttendanceEligible(scheduleId, record.enrollmentId);
          upsert.run(scheduleId, record.enrollmentId, record.status, clean(record.note));
        }
        return db.prepare("SELECT * FROM attendance_records WHERE schedule_id = ? ORDER BY enrollment_id").all(scheduleId);
      })();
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
    listPayments({ enrollmentId, month, classId } = {}) {
      const where = [];
      const params = [];
      if (enrollmentId) { where.push("payments.enrollment_id = ?"); params.push(enrollmentId); }
      if (month) { where.push("billing_month = ?"); params.push(month); }
      if (classId) { where.push("enrollments.class_id = ?"); params.push(classId); }
      return db.prepare(`SELECT payments.*, students.full_name, classes.name AS class_name, classes.id AS class_id FROM payments JOIN enrollments ON enrollments.id = payments.enrollment_id JOIN students ON students.id = enrollments.student_id JOIN classes ON classes.id = enrollments.class_id ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY billing_month DESC, students.full_name`).all(...params);
    },
    generateMonthlyInvoices(classId, billingMonth) {
      return tx(() => {
        const classRow = db.prepare("SELECT id, name, monthly_fee_vnd FROM classes WHERE id = ?").get(classId);
        if (!classRow) throw new Error("Không tìm thấy lớp học.");
        if (!Number.isSafeInteger(classRow.monthly_fee_vnd) || classRow.monthly_fee_vnd <= 0) {
          throw new Error("Lớp chưa khai báo học phí tháng nên không thể tạo hoá đơn.");
        }
        const enrollments = db.prepare("SELECT id FROM enrollments WHERE class_id = ? AND status = 'ACTIVE'").all(classId);
        const insert = db.prepare(`INSERT INTO payments(enrollment_id, billing_month, due_amount_vnd, paid_amount_vnd, status)
          VALUES (?, ?, ?, 0, 'UNPAID') ON CONFLICT(enrollment_id, billing_month) DO NOTHING`);
        let created = 0;
        for (const enrollment of enrollments) created += insert.run(enrollment.id, billingMonth, classRow.monthly_fee_vnd).changes;
        return { created, skipped: enrollments.length - created, dueAmount: classRow.monthly_fee_vnd, class_name: classRow.name };
      })();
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
      const attendance = db.prepare(`SELECT SUM(CASE WHEN a.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN a.status != 'EXCUSED' THEN 1 ELSE 0 END) AS eligible FROM attendance_records a JOIN schedules s ON s.id = a.schedule_id WHERE substr(s.starts_at, 1, 7) = ?`).get(month);
      const grades = db.prepare(`SELECT SUM(g.score) AS score, SUM(g.max_score) AS max_score FROM grades g WHERE substr(g.assessed_at, 1, 7) = ?`).get(month);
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
    reportTrends(month) {
      const months = monthRange(month);
      const revenueRows = db.prepare(`SELECT billing_month AS month,
        COALESCE(SUM(due_amount_vnd), 0) AS due_vnd,
        COALESCE(SUM(paid_amount_vnd), 0) AS paid_vnd
        FROM payments WHERE billing_month BETWEEN ? AND ? GROUP BY billing_month`).all(months[0], months.at(-1));
      const revenueByMonth = new Map(revenueRows.map((row) => [row.month, row]));
      const attendanceByClass = db.prepare(`SELECT c.id AS class_id, c.name AS class_name,
        SUM(CASE WHEN a.status IN ('PRESENT', 'LATE') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN a.status != 'EXCUSED' THEN 1 ELSE 0 END) AS eligible
        FROM attendance_records a
        JOIN schedules sch ON sch.id = a.schedule_id
        JOIN classes c ON c.id = sch.class_id
        WHERE substr(sch.starts_at, 1, 7) = ?
        GROUP BY c.id, c.name
        ORDER BY c.name, c.id`).all(month);
      return {
        revenue: months.map((monthLabel) => {
          const row = revenueByMonth.get(monthLabel);
          return { month: monthLabel, due_vnd: row?.due_vnd || 0, paid_vnd: row?.paid_vnd || 0 };
        }),
        attendanceByClass: attendanceByClass.map(({ class_id, class_name, present, eligible }) => ({
          class_id,
          class_name,
          rate: eligible ? present / eligible : 0,
        })),
      };
    },
  };
}
