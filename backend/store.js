import { isValidDate, localDateString, toWallClock } from "./dates.js";
import { sessionsOverlap } from "../shared/weeklySessions.js";
import { createCancellations, hasAttendance, lockSession, lockSessionForAttendance, refuseIfMakeupExists } from "./cancellations.js";
import { withTransaction } from "./db.js";
import { badRequest, HttpError } from "./http.js";
import { changed, many, one } from "./query.js";

const clean = (value) => typeof value === "string" ? value.trim() : "";
const userColumns = "id, username, display_name, role, is_active, created_at, updated_at";
const normalizeSearch = (value) => clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLocaleLowerCase("vi");
// Học sinh rời lớp được tô vàng, trừ khi giáo viên đã tự chọn màu.
const markLeft = "highlight = CASE WHEN highlight = '' THEN 'YELLOW' ELSE highlight END";
// Lưu lại mà em vẫn vắng thì giữ lần đã báo phụ huynh; đổi trạng thái thì phải báo lại.
const keepNotice = ["notified_at", "notified_by"].map((column) => `${column} = CASE
  WHEN attendance_records.status = 'ABSENT' AND EXCLUDED.status = 'ABSENT' THEN attendance_records.${column} END`).join(", ");
const studentNameKey = (value) => clean(value).normalize("NFC").toLocaleLowerCase("vi");

async function insertStudentRecord(executor, data) {
  const row = await one(executor, `INSERT INTO students(
    full_name, date_of_birth, contact_phone, address, notes, grade_level,
    call_name, gender, school_class, school_name, parent_name, registered_subjects
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`, [
    clean(data.full_name),
    clean(data.date_of_birth),
    clean(data.contact_phone),
    clean(data.address),
    clean(data.notes),
    data.grade_level ?? null,
    clean(data.call_name),
    clean(data.gender),
    clean(data.school_class),
    clean(data.school_name),
    clean(data.parent_name),
    clean(data.registered_subjects),
  ]);
  return row.id;
}

function activeStatus(due, paid) {
  return paid === 0 ? "UNPAID" : paid >= due ? "PAID" : "PARTIAL";
}

export function monthRange(endMonth, count = 6) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(endMonth);
  if (!match || !Number.isInteger(count) || count < 1) throw badRequest("Khoảng tháng báo cáo không hợp lệ.");
  const endYear = Number(match[1]);
  const endIndex = Number(match[2]) - 1;
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(endYear, endIndex - (count - index - 1), 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

// Cộng trừ ngày trên chuỗi "YYYY-MM-DD" theo UTC để không lệch vì múi giờ.
function addDays(date, days) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

// Giờ địa phương hiện tại, cùng định dạng với giờ buổi học.
const localNow = () => toWallClock(new Date().toISOString());

export function createStore(db, { today = localDateString, now = localNow } = {}) {
  const getUser = (id, executor = db) => one(executor, `SELECT ${userColumns} FROM users WHERE id = $1`, [id]);

  async function getStudent(id, executor = db) {
    const student = await one(executor, "SELECT * FROM students WHERE id = $1", [id]);
    if (!student) return undefined;
    student.classes = await many(executor, `SELECT c.id, c.name FROM enrollments e
      JOIN classes c ON c.id = e.class_id
      WHERE e.student_id = $1 AND e.status = 'ACTIVE' ORDER BY c.name`, [id]);
    return student;
  }

  async function assertAttendanceEligible(scheduleId, enrollmentId, executor) {
    const schedule = await one(executor, `SELECT class_id, substring(starts_at from 1 for 10) AS session_date
      FROM schedules WHERE id = $1`, [scheduleId]);
    const enrollment = await one(executor, "SELECT class_id, joined_on, left_on FROM enrollments WHERE id = $1", [enrollmentId]);
    if (!schedule || !enrollment || schedule.class_id !== enrollment.class_id
      || enrollment.joined_on > schedule.session_date
      || (enrollment.left_on && enrollment.left_on < schedule.session_date)) {
      throw badRequest("Học sinh không thuộc lớp hoặc chưa/không còn theo học vào ngày buổi học.");
    }
  }

  async function createEnrollmentRecord({ classId, studentId, joinedOn, highlight = "" }, executor, requireGradeMatch = false) {
    if (!isValidDate(joinedOn)) throw badRequest("Ngày nhập học không hợp lệ.");
    const student = await one(executor, "SELECT status, grade_level FROM students WHERE id = $1", [studentId]);
    const classRow = await one(executor, "SELECT is_active, grade_level FROM classes WHERE id = $1", [classId]);
    if (!student || student.status !== "ACTIVE") throw badRequest("Chỉ xếp lớp cho học sinh đang học.");
    if (!classRow || !classRow.is_active) throw badRequest("Chỉ xếp lớp vào lớp đang hoạt động.");
    if (requireGradeMatch && (student.grade_level === null || classRow.grade_level === null)) {
      throw badRequest("Cần khai báo khối của học sinh và lớp trước khi xếp lớp.");
    }
    if (student.grade_level !== null && classRow.grade_level !== null && student.grade_level !== classRow.grade_level) {
      throw badRequest("Chỉ xếp học sinh cùng khối với lớp.");
    }
    return one(executor, "INSERT INTO enrollments(class_id, student_id, joined_on, highlight) VALUES ($1, $2, $3, $4) RETURNING *", [classId, studentId, joinedOn, highlight]);
  }

  async function closeStudentEnrollments(id, executor) {
    const leftOn = today();
    if (!isValidDate(leftOn)) throw new Error("The application date provider returned an invalid date.");
    await executor.query(`UPDATE enrollments SET status = 'INACTIVE',
      left_on = $1::date, ${markLeft}, updated_at = CURRENT_TIMESTAMP
      WHERE student_id = $2 AND status = 'ACTIVE'`, [leftOn, id]);
  }

  // Buổi học kèm sĩ số vào đúng ngày đó (cùng điều kiện với attendanceRoster), số em đã điểm danh và thông tin nghỉ, bù.
  // record_count đếm cả lượt của em nay không còn trong danh sách buổi đó; marked_count thì không.
  // condition nhận biểu thức SQL của ngày buổi học và lọc bằng các giá trị trong values ($1, $2…).
  function listDaySessions({ condition, values, teacherId, order = "sc.starts_at, sc.id", having = "" }) {
    const day = "substring(sc.starts_at from 1 for 10)";
    return many(db, `SELECT sc.id, sc.class_id, c.name AS class_name, sc.starts_at, sc.ends_at, sc.location,
        COUNT(e.id) AS student_count, COUNT(a.id) AS marked_count, sc.notes,
        (SELECT COUNT(*) FROM attendance_records r WHERE r.schedule_id = sc.id) AS record_count,
        sc.cancelled_at IS NOT NULL AS cancelled,
        (SELECT u.display_name FROM users u WHERE u.id = sc.cancelled_by) AS cancelled_by_name,
        sc.cancel_notified_at IS NOT NULL AS cancel_notified, sc.makeup_skipped,
        (SELECT json_build_object('id', m.id, 'starts_at', m.starts_at, 'cancelled', m.cancelled_at IS NOT NULL)
          FROM schedules m WHERE m.makeup_for = sc.id) AS makeup,
        (SELECT json_build_object('id', o.id, 'starts_at', o.starts_at) FROM schedules o WHERE o.id = sc.makeup_for) AS makeup_for
      FROM schedules sc JOIN classes c ON c.id = sc.class_id
      LEFT JOIN enrollments e ON e.class_id = sc.class_id AND e.joined_on <= ${day}::date
        AND (e.left_on IS NULL OR e.left_on >= ${day}::date)
      LEFT JOIN attendance_records a ON a.schedule_id = sc.id AND a.enrollment_id = e.id
      WHERE ${condition(day)}
        ${teacherId ? `AND EXISTS (SELECT 1 FROM class_teachers ct WHERE ct.class_id = sc.class_id AND ct.teacher_id = $${values.length + 1})` : ""}
      GROUP BY sc.id, c.name ${having}
      ORDER BY ${order}`, teacherId ? [...values, teacherId] : values);
  }

  // Vắng chưa báo phụ huynh, mọi ngày, cũ nhất trước.
  function listPendingAbsences() {
    return many(db, `SELECT a.id, s.full_name, s.parent_name, s.contact_phone, c.name AS class_name, sc.starts_at
      FROM attendance_records a JOIN enrollments e ON e.id = a.enrollment_id
      JOIN students s ON s.id = e.student_id JOIN schedules sc ON sc.id = a.schedule_id
      JOIN classes c ON c.id = sc.class_id
      WHERE a.status = 'ABSENT' AND a.notified_at IS NULL
      ORDER BY sc.starts_at, s.full_name, a.id`);
  }

  // Buổi nghỉ chưa báo phụ huynh hoặc chưa xếp bù, mọi ngày, cũ nhất trước.
  function listOpenCancellations() {
    return listDaySessions({
      condition: () => `sc.cancelled_at IS NOT NULL AND (sc.cancel_notified_at IS NULL
        OR (NOT sc.makeup_skipped AND NOT EXISTS (SELECT 1 FROM schedules m WHERE m.makeup_for = sc.id)))`,
      values: [],
    });
  }

  async function tuitionSummary(date) {
    const month = date.slice(0, 7);
    const owing = await one(db, `SELECT COUNT(DISTINCT e.student_id) AS count
      FROM payments p JOIN enrollments e ON e.id = p.enrollment_id
      WHERE p.billing_month = $1 AND p.due_amount_vnd > p.paid_amount_vnd`, [month]);
    const missing = await one(db, `SELECT COUNT(*) AS count FROM classes c
      WHERE c.is_active = TRUE AND c.monthly_fee_vnd > 0
        AND EXISTS (SELECT 1 FROM enrollments e WHERE e.class_id = c.id
          AND e.joined_on <= $2::date AND (e.left_on IS NULL OR e.left_on >= $2::date))
        AND NOT EXISTS (SELECT 1 FROM payments p JOIN enrollments e ON e.id = p.enrollment_id
          WHERE e.class_id = c.id AND p.billing_month = $1)`, [month, date]);
    return { month, students_owing: owing.count, classes_without_invoices: missing.count };
  }

  // Lớp kèm sĩ số và giáo viên. Có teacherId là xem theo giáo viên: chỉ lớp được phân công, bỏ học phí.
  async function selectClasses({ includeInactive = false, teacherId, classId } = {}) {
    const where = [];
    const values = [];
    if (!includeInactive) where.push("classes.is_active = TRUE");
    if (classId) { values.push(classId); where.push(`classes.id = $${values.length}`); }
    if (teacherId) {
      values.push(teacherId);
      where.push(`EXISTS (SELECT 1 FROM class_teachers ct WHERE ct.class_id = classes.id AND ct.teacher_id = $${values.length})`);
    }
    const rows = await many(db, `SELECT classes.*,
      (SELECT COUNT(DISTINCT e.student_id) FROM enrollments e JOIN students s ON s.id = e.student_id
        WHERE e.class_id = classes.id AND e.status = 'ACTIVE' AND s.status = 'ACTIVE') AS student_count,
      COALESCE(json_agg(json_build_object('id', users.id, 'display_name', users.display_name))
        FILTER (WHERE users.id IS NOT NULL), '[]'::json) AS teachers
      FROM classes LEFT JOIN class_teachers ON class_teachers.class_id = classes.id
      LEFT JOIN users ON users.id = class_teachers.teacher_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      GROUP BY classes.id ORDER BY classes.name`, values);
    if (teacherId) for (const row of rows) delete row.monthly_fee_vnd;
    return rows;
  }

  // Mọi buổi của một lớp kèm sĩ số và số em đã điểm danh, mới nhất trước.
  function listClassSessions(classId) {
    return listDaySessions({ condition: () => "sc.class_id = $1", values: [classId], order: "sc.starts_at DESC, sc.id DESC" });
  }

  // Buổi mà nút "Điểm danh" của lớp mở: buổi hôm nay đầu tiên chưa xong, buổi cuối hôm nay, rồi buổi gần nhất đã qua.
  // Buổi nghỉ không điểm danh được nên bỏ qua.
  async function attendanceSessionId(classId) {
    const date = today();
    const sessions = (await listClassSessions(classId)).filter((session) => !session.cancelled);
    const current = sessions.filter((session) => session.starts_at.slice(0, 10) === date).reverse();
    const session = current.find((row) => row.marked_count < row.student_count)
      ?? current.at(-1)
      ?? sessions.find((row) => row.starts_at.slice(0, 10) < date);
    return session?.id ?? null;
  }

  async function classTuition(classId) {
    const month = today().slice(0, 7);
    const row = await one(db, `SELECT COUNT(DISTINCT e.student_id) FILTER (WHERE p.due_amount_vnd > p.paid_amount_vnd) AS students_owing,
        COUNT(*) AS invoice_count
      FROM payments p JOIN enrollments e ON e.id = p.enrollment_id
      WHERE p.billing_month = $1 AND e.class_id = $2`, [month, classId]);
    return { month, students_owing: row.students_owing, has_invoices: row.invoice_count > 0 };
  }

  return {
    ...createCancellations(db),
    getUser,
    findUserByUsername(username) {
      return one(db, "SELECT * FROM users WHERE lower(username) = lower($1)", [clean(username)]);
    },
    listUsers() {
      return many(db, `SELECT ${userColumns} FROM users ORDER BY role, display_name, id`);
    },
    async createUser({ username, displayName, passwordHash, passwordSalt, role }) {
      const user = await one(db, "INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ($1, $2, $3, $4, $5) RETURNING id", [clean(username), clean(displayName), passwordHash, passwordSalt, role]);
      return getUser(user.id);
    },
    async updateTeacher(id, { username, displayName, passwordHash, passwordSalt }) {
      const existing = await one(db, "SELECT role FROM users WHERE id = $1", [id]);
      if (!existing) return undefined;
      if (existing.role !== "TEACHER") throw badRequest("Không thể thay đổi vai trò tài khoản.");
      const updated = await one(db, `UPDATE users SET username = $1, display_name = $2,
        password_hash = COALESCE($3, password_hash), password_salt = COALESCE($4, password_salt),
        updated_at = CURRENT_TIMESTAMP WHERE id = $5 RETURNING id`, [clean(username), clean(displayName), passwordHash || null, passwordSalt || null, id]);
      if (passwordHash) await db.query("DELETE FROM sessions WHERE user_id = $1", [id]);
      return updated ? getUser(id) : undefined;
    },
    updateUserRole() {
      throw badRequest("Không thể thay đổi vai trò tài khoản.");
    },
    async setUserActive(id, active) {
      return withTransaction(db, async (client) => {
        const user = await one(client, "SELECT role, is_active FROM users WHERE id = $1", [id]);
        if (!user) return undefined;
        if (!active && user.role === "ADMIN" && user.is_active) {
          const count = await one(client, "SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN' AND is_active = TRUE");
          if (count.count <= 1) throw badRequest("Không thể khóa quản trị viên đang hoạt động cuối cùng.");
        }
        await client.query("UPDATE users SET is_active = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [active, id]);
        if (!active) await client.query("DELETE FROM sessions WHERE user_id = $1", [id]);
        return getUser(id, client);
      });
    },
    async resetPassword(id, { passwordHash, passwordSalt }) {
      const updated = await one(db, `UPDATE users SET password_hash = $1, password_salt = $2,
        updated_at = CURRENT_TIMESTAMP WHERE id = $3 AND role = 'TEACHER' RETURNING id`, [passwordHash, passwordSalt, id]);
      if (!updated) return undefined;
      await db.query("DELETE FROM sessions WHERE user_id = $1", [id]);
      return getUser(id);
    },
    async revokeUserSessions(id) {
      await db.query("DELETE FROM sessions WHERE user_id = $1", [id]);
    },
    async revokeSessionTokenHash(tokenHash) {
      await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
    },
    listClasses({ includeInactive = false, teacherId } = {}) {
      return selectClasses({ includeInactive, teacherId });
    },
    async classExists(id) {
      return Boolean(await one(db, "SELECT 1 FROM classes WHERE id = $1", [id]));
    },
    async classDetail(id, { teacherId } = {}) {
      const [row] = await selectClasses({ includeInactive: true, teacherId, classId: id });
      if (!row) return undefined;
      const nextSession = await one(db, `SELECT id, starts_at, ends_at, location FROM schedules
        WHERE class_id = $1 AND ends_at > $2 AND cancelled_at IS NULL ORDER BY starts_at, id LIMIT 1`, [id, now()]);
      const { name, description, grade_level, is_active, student_count, teachers } = row;
      const detail = {
        id: row.id, name, description, grade_level, is_active, student_count, teachers,
        next_session: nextSession ?? null,
        attendance_session_id: await attendanceSessionId(id),
      };
      if (teacherId) return detail;
      return { ...detail, monthly_fee_vnd: row.monthly_fee_vnd, tuition: await classTuition(id) };
    },
    async classSessions(id) {
      return { date: today(), sessions: await listClassSessions(id) };
    },
    // Chuyên cần một tháng, không tính buổi nghỉ, mỗi em một dòng dù học nhiều đợt.
    // statuses thiếu khóa nghĩa là em không học buổi đó.
    async classAttendance(id, month) {
      const sessions = await many(db, `SELECT id, starts_at FROM schedules
        WHERE class_id = $1 AND left(starts_at, 7) = $2 AND cancelled_at IS NULL ORDER BY starts_at, id`, [id, month]);
      const day = "substring(sc.starts_at from 1 for 10)::date";
      // Điều kiện theo học giống attendanceRoster. Hai đợt cùng khớp một buổi: ưu tiên lượt đã điểm danh,
      // rồi đợt đang ACTIVE, rồi đợt mới nhất.
      const rows = await many(db, `SELECT m.schedule_id, m.student_id, s.full_name, m.status,
          (SELECT CASE WHEN bool_or(e.status = 'ACTIVE') THEN NULL ELSE MAX(e.left_on) END FROM enrollments e
            WHERE e.class_id = $1 AND e.student_id = m.student_id) AS left_on
        FROM (SELECT DISTINCT ON (sc.id, e.student_id) sc.id AS schedule_id, e.student_id, a.status
          FROM schedules sc JOIN enrollments e ON e.class_id = sc.class_id AND e.joined_on <= ${day}
            AND (e.left_on IS NULL OR e.left_on >= ${day})
          LEFT JOIN attendance_records a ON a.schedule_id = sc.id AND a.enrollment_id = e.id
          WHERE sc.class_id = $1 AND left(sc.starts_at, 7) = $2 AND sc.cancelled_at IS NULL
          ORDER BY sc.id, e.student_id, (a.id IS NOT NULL) DESC, (e.status = 'ACTIVE') DESC, e.id DESC) m
        JOIN students s ON s.id = m.student_id
        ORDER BY s.full_name, s.id`, [id, month]);
      const students = new Map();
      for (const { schedule_id: scheduleId, student_id, full_name, left_on, status } of rows) {
        if (!students.has(student_id)) students.set(student_id, { student_id, full_name, left_on, statuses: {} });
        students.get(student_id).statuses[scheduleId] = status ?? "";
      }
      return { month, sessions, students: [...students.values()] };
    },
    async createClass({ name, description = "", monthlyFeeVnd = 0, gradeLevel = null }) {
      const row = await one(db, "INSERT INTO classes(name, description, monthly_fee_vnd, grade_level) VALUES ($1, $2, $3, $4) RETURNING id", [clean(name), clean(description), monthlyFeeVnd, gradeLevel]);
      return one(db, "SELECT * FROM classes WHERE id = $1", [row.id]);
    },
    async updateClass(id, { name, description = "", monthlyFeeVnd = 0, gradeLevel, isActive = true }) {
      const row = await one(db, `UPDATE classes SET name = $1, description = $2, monthly_fee_vnd = $3,
        grade_level = COALESCE($4, grade_level), is_active = $5, updated_at = CURRENT_TIMESTAMP
        WHERE id = $6 RETURNING *`, [clean(name), clean(description), monthlyFeeVnd, gradeLevel ?? null, isActive, id]);
      return row;
    },
    async assignTeachers(classId, teacherIds) {
      return withTransaction(db, async (client) => {
        if (!await one(client, "SELECT 1 FROM classes WHERE id = $1", [classId])) throw badRequest("Không tìm thấy lớp học.");
        const uniqueIds = [...new Set(teacherIds.map(Number))];
        for (const id of uniqueIds) {
          const teacher = await one(client, "SELECT role, is_active FROM users WHERE id = $1", [id]);
          if (!teacher || teacher.role !== "TEACHER" || !teacher.is_active) throw badRequest("Chỉ có thể gán giáo viên đang hoạt động.");
        }
        await client.query("DELETE FROM class_teachers WHERE class_id = $1", [classId]);
        for (const id of uniqueIds) await client.query("INSERT INTO class_teachers(class_id, teacher_id) VALUES ($1, $2)", [classId, id]);
        return uniqueIds;
      });
    },
    async importClass({ name, gradeLevel, students }) {
      const className = clean(name);
      const joinedOn = today();
      if (!isValidDate(joinedOn)) throw new Error("The application date provider returned an invalid date.");
      return withTransaction(db, async (client) => {
        let classRow = await one(client, "SELECT * FROM classes WHERE lower(btrim(name)) = lower($1)", [className]);
        let created = false;
        if (!classRow) {
          const inserted = await one(client, "INSERT INTO classes(name, description, monthly_fee_vnd, grade_level) VALUES ($1, '', 0, $2) RETURNING id", [className, gradeLevel]);
          classRow = await one(client, "SELECT * FROM classes WHERE id = $1", [inserted.id]);
          created = true;
        } else {
          if (!classRow.is_active) throw badRequest(`Lớp “${classRow.name}” đã bị khóa; mở lớp trước khi nhập.`);
          if (classRow.grade_level !== null && classRow.grade_level !== gradeLevel) {
            throw badRequest(`Lớp “${classRow.name}” đang thuộc khối ${classRow.grade_level}; chọn đúng khối hoặc tên lớp khác.`);
          }
          if (classRow.grade_level === null) {
            await client.query("UPDATE classes SET grade_level = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [gradeLevel, classRow.id]);
            classRow.grade_level = gradeLevel;
          }
        }

        const existingStudents = await many(client, "SELECT id, full_name, status, grade_level FROM students");
        const studentsByName = new Map();
        for (const student of existingStudents) {
          const key = studentNameKey(student.full_name);
          if (!studentsByName.has(key)) studentsByName.set(key, []);
          studentsByName.get(key).push(student);
        }
        const enrolledIds = new Set((await many(client, "SELECT student_id FROM enrollments WHERE class_id = $1 AND status = 'ACTIVE'", [classRow.id])).map((row) => row.student_id));
        const seenNames = new Set();
        const skipped = [];
        let imported = 0;
        let existing = 0;
        let enrolled = 0;
        let alreadyEnrolled = 0;

        for (const row of students) {
          const fullName = clean(row.full_name);
          const key = studentNameKey(fullName);
          if (!key) {
            skipped.push({ full_name: fullName || "(không tên)", reason: "Thiếu họ tên." });
            continue;
          }
          if (seenNames.has(key)) {
            skipped.push({ full_name: fullName, reason: "Trùng họ tên trong file." });
            continue;
          }
          seenNames.add(key);
          const matches = studentsByName.get(key) || [];
          if (matches.length) {
            const student = matches.find((item) => item.status === "ACTIVE" && (item.grade_level === null || item.grade_level === gradeLevel));
            if (!student) {
              const match = matches[0];
              const reason = match.status !== "ACTIVE"
                ? "Học sinh đã nghỉ học."
                : match.grade_level !== null && match.grade_level !== gradeLevel
                  ? `Học sinh thuộc khối ${match.grade_level}, khác khối lớp ${gradeLevel}.`
                  : "Không thể dùng hồ sơ học sinh đã có.";
              skipped.push({ full_name: fullName, reason });
              continue;
            }
            existing++;
            await client.query(`UPDATE students SET
              call_name = COALESCE(NULLIF($2, ''), call_name),
              gender = COALESCE(NULLIF($3, ''), gender),
              date_of_birth = COALESCE(NULLIF($4, ''), date_of_birth),
              contact_phone = COALESCE(NULLIF($5, ''), contact_phone),
              address = COALESCE(NULLIF($6, ''), address),
              school_class = COALESCE(NULLIF($7, ''), school_class),
              school_name = COALESCE(NULLIF($8, ''), school_name),
              parent_name = COALESCE(NULLIF($9, ''), parent_name),
              registered_subjects = COALESCE(NULLIF($10, ''), registered_subjects),
              notes = COALESCE(NULLIF($11, ''), notes),
              grade_level = COALESCE(grade_level, $12),
              updated_at = CURRENT_TIMESTAMP
              WHERE id = $1`, [
              student.id, clean(row.call_name), clean(row.gender), clean(row.date_of_birth),
              clean(row.contact_phone), clean(row.address), clean(row.school_class), clean(row.school_name),
              clean(row.parent_name), clean(row.registered_subjects), clean(row.notes), gradeLevel,
            ]);
            if (enrolledIds.has(student.id)) {
              if (row.highlight) {
                await client.query("UPDATE enrollments SET highlight = $1, updated_at = CURRENT_TIMESTAMP WHERE class_id = $2 AND student_id = $3 AND status = 'ACTIVE'", [row.highlight, classRow.id, student.id]);
              }
              alreadyEnrolled++;
              continue;
            }
            await createEnrollmentRecord({ classId: classRow.id, studentId: student.id, joinedOn, highlight: row.highlight }, client);
            enrolledIds.add(student.id);
            enrolled++;
          } else {
            const studentId = await insertStudentRecord(client, { ...row, full_name: fullName, grade_level: gradeLevel });
            imported++;
            await createEnrollmentRecord({ classId: classRow.id, studentId, joinedOn, highlight: row.highlight }, client);
            enrolledIds.add(studentId);
            enrolled++;
          }
        }

        return { class: classRow, created, imported, existing, enrolled, alreadyEnrolled, skipped };
      });
    },
    async listStudents({ query = "", classId, teacherId, includeInactive = false } = {}) {
      const params = [];
      const conditions = [];
      if (!includeInactive) conditions.push("students.status = 'ACTIVE'");
      if (classId) { params.push(classId); conditions.push(`EXISTS (SELECT 1 FROM enrollments ef WHERE ef.student_id = students.id AND ef.class_id = $${params.length} AND ef.status = 'ACTIVE')`); }
      if (teacherId) { params.push(teacherId); conditions.push(`EXISTS (SELECT 1 FROM enrollments ef JOIN class_teachers ct ON ct.class_id = ef.class_id WHERE ef.student_id = students.id AND ef.status = 'ACTIVE' AND ct.teacher_id = $${params.length})`); }
      const rows = await many(db, `SELECT students.*,
        COALESCE(json_agg(json_build_object('id', c.id, 'name', c.name) ORDER BY c.name)
          FILTER (WHERE c.id IS NOT NULL), '[]'::json) AS classes
        FROM students
        LEFT JOIN enrollments e ON e.student_id = students.id AND e.status = 'ACTIVE'
        LEFT JOIN classes c ON c.id = e.class_id
        ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
        GROUP BY students.id
        ORDER BY students.full_name, students.id`, params);
      const normalizedQuery = normalizeSearch(query);
      return normalizedQuery
        ? rows.filter((student) =>
          ["full_name", "call_name", "parent_name", "school_class", "school_name"]
            .some((field) => normalizeSearch(student[field]).includes(normalizedQuery))
          || clean(student.contact_phone).includes(clean(query)))
        : rows;
    },
    getStudent,
    async createStudent(data) {
      const id = await insertStudentRecord(db, data);
      return getStudent(id);
    },
    async updateStudent(id, data) {
      return withTransaction(db, async (client) => {
        const row = data.status === undefined
          ? await one(client, `UPDATE students SET full_name = $1, date_of_birth = $2, contact_phone = $3,
            address = $4, notes = $5, grade_level = $6,
            call_name = $7, gender = $8, school_class = $9, school_name = $10,
            parent_name = $11, registered_subjects = $12, updated_at = CURRENT_TIMESTAMP
            WHERE id = $13 RETURNING id`, [
            clean(data.full_name), clean(data.date_of_birth), clean(data.contact_phone), clean(data.address),
            clean(data.notes), data.grade_level ?? null, clean(data.call_name), clean(data.gender),
            clean(data.school_class), clean(data.school_name), clean(data.parent_name),
            clean(data.registered_subjects), id,
          ])
          : await one(client, `UPDATE students SET full_name = $1, date_of_birth = $2, contact_phone = $3,
            address = $4, notes = $5, status = $6, grade_level = $7,
            call_name = $8, gender = $9, school_class = $10, school_name = $11,
            parent_name = $12, registered_subjects = $13, updated_at = CURRENT_TIMESTAMP
            WHERE id = $14 RETURNING id`, [
            clean(data.full_name), clean(data.date_of_birth), clean(data.contact_phone), clean(data.address),
            clean(data.notes), data.status, data.grade_level ?? null, clean(data.call_name), clean(data.gender),
            clean(data.school_class), clean(data.school_name), clean(data.parent_name),
            clean(data.registered_subjects), id,
          ]);
        if (!row) return undefined;
        if (data.status === "INACTIVE") await closeStudentEnrollments(id, client);
        return getStudent(id, client);
      });
    },
    async setStudentStatus(id, status) {
      return withTransaction(db, async (client) => {
        const row = await one(client, "UPDATE students SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id", [status, id]);
        if (!row) return undefined;
        if (status === "INACTIVE") await closeStudentEnrollments(id, client);
        return getStudent(id, client);
      });
    },
    async deleteStudent(id) {
      return changed(db, "DELETE FROM students WHERE id = $1", [id]);
    },
    async listEnrollments({ classId, studentId } = {}) {
      const conditions = [];
      const params = [];
      if (classId) { params.push(classId); conditions.push(`e.class_id = $${params.length}`); }
      if (studentId) { params.push(studentId); conditions.push(`e.student_id = $${params.length}`); }
      return many(db, `SELECT e.*, s.full_name, c.name AS class_name
        FROM enrollments e JOIN students s ON s.id = e.student_id JOIN classes c ON c.id = e.class_id
        ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
        ORDER BY e.joined_on DESC, e.id DESC`, params);
    },
    // Danh sách lớp như trên giấy: giữ cả học sinh đã nghỉ, mỗi em một dòng theo đợt học mới nhất.
    async listRoster(classId) {
      return many(db, `SELECT s.*, e.id AS enrollment_id, e.status AS enrollment_status,
          e.joined_on, e.left_on, e.highlight
        FROM (SELECT DISTINCT ON (student_id) * FROM enrollments WHERE class_id = $1
          ORDER BY student_id, (status = 'ACTIVE') DESC, id DESC) e
        JOIN students s ON s.id = e.student_id
        ORDER BY s.full_name, s.id`, [classId]);
    },
    // Trả về { duplicate } nếu đã có hồ sơ trùng tên mà người dùng chưa xác nhận tạo thêm.
    async addRosterStudent({ classId, data, allowDuplicate = false }) {
      return withTransaction(db, async (client) => {
        const classRow = await one(client, "SELECT grade_level FROM classes WHERE id = $1", [classId]);
        if (!classRow) throw badRequest("Không tìm thấy lớp học.");
        if (!allowDuplicate) {
          const key = studentNameKey(data.full_name);
          const names = await many(client, "SELECT full_name FROM students");
          if (names.some((row) => studentNameKey(row.full_name) === key)) return { duplicate: true };
        }
        const studentId = await insertStudentRecord(client, { ...data, grade_level: classRow.grade_level });
        await createEnrollmentRecord({ classId, studentId, joinedOn: today() }, client);
        return { student: await getStudent(studentId, client) };
      });
    },
    async setEnrollmentHighlight(id, highlight) {
      return one(db, "UPDATE enrollments SET highlight = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *", [highlight, id]);
    },
    createEnrollment({ classId, studentId, joinedOn }) {
      return createEnrollmentRecord({ classId, studentId, joinedOn }, db);
    },
    async createEnrollments({ classId, studentIds, joinedOn }) {
      return withTransaction(db, async (client) => {
        const rows = [];
        for (const studentId of [...new Set(studentIds)]) {
          rows.push(await createEnrollmentRecord({ classId, studentId, joinedOn }, client, true));
        }
        return rows;
      });
    },
    async leaveEnrollment(id, leftOn) {
      if (!isValidDate(leftOn)) throw badRequest("Ngày rút lớp không hợp lệ.");
      const enrollment = await one(db, "SELECT joined_on FROM enrollments WHERE id = $1 AND status = 'ACTIVE'", [id]);
      if (!enrollment) return undefined;
      if (leftOn < enrollment.joined_on) throw badRequest("Ngày rút lớp không thể trước ngày nhập học.");
      return one(db, `UPDATE enrollments SET status = 'INACTIVE', left_on = $1, ${markLeft},
        updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND status = 'ACTIVE' RETURNING *`, [leftOn, id]);
    },
    async listSchedules({ classId, teacherId } = {}) {
      const where = [];
      const params = [];
      if (classId) { params.push(classId); where.push(`schedules.class_id = $${params.length}`); }
      if (teacherId) { params.push(teacherId); where.push(`EXISTS (SELECT 1 FROM class_teachers ct WHERE ct.class_id = schedules.class_id AND ct.teacher_id = $${params.length})`); }
      return many(db, `SELECT schedules.*, classes.name AS class_name FROM schedules
        JOIN classes ON classes.id = schedules.class_id ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY starts_at DESC`, params);
    },
    getSchedule(id) {
      return one(db, "SELECT * FROM schedules WHERE id = $1", [id]);
    },
    async getSession(id) {
      const [session] = await listDaySessions({ condition: () => "sc.id = $1", values: [id] });
      return session;
    },
    // Bảy ngày kể từ from, cũ trước.
    async weekSessions({ from, classId, teacherId }) {
      const values = [from, addDays(from, 6)];
      if (classId) values.push(classId);
      const sessions = await listDaySessions({
        condition: (day) => `${day} BETWEEN $1 AND $2 ${classId ? "AND sc.class_id = $3" : ""}`, values, teacherId,
      });
      return { from, date: today(), sessions };
    },
    async createSchedule(data, createdBy) {
      const row = await one(db, `INSERT INTO schedules(class_id, starts_at, ends_at, location, notes, created_by)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, [data.class_id, data.starts_at, data.ends_at, clean(data.location), clean(data.notes), createdBy]);
      return this.getSchedule(row.id);
    },
    // Bỏ qua buổi trùng giờ với buổi khác của chính lớp đó, nên gửi lại cùng một lịch không tạo trùng.
    async createSchedules(classId, rows, createdBy) {
      return withTransaction(db, async (client) => {
        // Khóa dòng lớp để hai lần tạo cùng lúc không chen vào nhau.
        if (!await one(client, "SELECT id FROM classes WHERE id = $1 FOR UPDATE", [classId])) throw badRequest("Không tìm thấy lớp học.");
        const taken = await many(client, "SELECT starts_at, ends_at FROM schedules WHERE class_id = $1", [classId]);
        let created = 0;
        for (const row of rows) {
          if (taken.some((other) => sessionsOverlap(other, row))) continue;
          await client.query(`INSERT INTO schedules(class_id, starts_at, ends_at, location, notes, created_by)
            VALUES ($1, $2, $3, $4, $5, $6)`, [classId, row.starts_at, row.ends_at, clean(row.location), clean(row.notes), createdBy]);
          taken.push(row);
          created++;
        }
        return { created, skipped: rows.length - created };
      });
    },
    async updateSchedule(id, data) {
      return withTransaction(db, async (client) => {
        const old = await lockSession(client, id);
        if (old.cancelled_at) throw new HttpError("Buổi học đã báo nghỉ. Hãy hoàn tác báo nghỉ trước khi sửa.", 409);
        if (data.class_id !== old.class_id) {
          if (old.makeup_for) throw new HttpError("Buổi bù phải cùng lớp với buổi nghỉ.", 409);
          if (await hasAttendance(client, id)) {
            throw new HttpError("Buổi học đã có điểm danh. Hãy xoá điểm danh của buổi này trước khi chuyển sang lớp khác.", 409);
          }
        }
        return one(client, `UPDATE schedules SET class_id = $1, starts_at = $2, ends_at = $3, location = $4,
          notes = $5, updated_at = CURRENT_TIMESTAMP WHERE id = $6 RETURNING *`,
        [data.class_id, data.starts_at, data.ends_at, clean(data.location), clean(data.notes), id]);
      });
    },
    async deleteSchedule(id) {
      await withTransaction(db, async (client) => {
        await lockSession(client, id);
        await refuseIfMakeupExists(client, id);
        if (await hasAttendance(client, id)) {
          throw new HttpError("Buổi học đã có điểm danh. Hãy xoá điểm danh của buổi này trước khi xoá buổi học.", 409);
        }
        await client.query("DELETE FROM schedules WHERE id = $1", [id]);
      });
    },
    async listAttendance({ scheduleId } = {}) {
      const filter = scheduleId ? "WHERE a.schedule_id = $1" : "";
      return many(db, `SELECT a.*, e.student_id, s.full_name, c.name AS class_name, sch.starts_at
        FROM attendance_records a JOIN enrollments e ON e.id = a.enrollment_id
        JOIN students s ON s.id = e.student_id JOIN schedules sch ON sch.id = a.schedule_id
        JOIN classes c ON c.id = sch.class_id ${filter} ORDER BY s.full_name`, scheduleId ? [scheduleId] : []);
    },
    async saveAttendance({ scheduleId, enrollmentId, status, note = "" }) {
      return withTransaction(db, async (client) => {
        await lockSessionForAttendance(client, scheduleId);
        await assertAttendanceEligible(scheduleId, enrollmentId, client);
        return one(client, `INSERT INTO attendance_records(schedule_id, enrollment_id, status, note)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT(schedule_id, enrollment_id) DO UPDATE SET status = EXCLUDED.status,
            note = EXCLUDED.note, recorded_at = CURRENT_TIMESTAMP, ${keepNotice} RETURNING *`,
        [scheduleId, enrollmentId, status, clean(note)]);
      });
    },
    async updateAttendance(id, { scheduleId, enrollmentId, status, note = "" }) {
      return withTransaction(db, async (client) => {
        await lockSessionForAttendance(client, scheduleId);
        if (!await one(client, "SELECT id FROM attendance_records WHERE id = $1", [id])) return undefined;
        await assertAttendanceEligible(scheduleId, enrollmentId, client);
        // Vế phải của SET đọc giá trị cũ, nên so được buổi, học sinh và trạng thái trước khi sửa.
        const unchanged = "schedule_id = $1 AND enrollment_id = $2 AND status = 'ABSENT' AND $3 = 'ABSENT'";
        return one(client, `UPDATE attendance_records SET schedule_id = $1, enrollment_id = $2, status = $3,
          note = $4, recorded_at = CURRENT_TIMESTAMP,
          notified_at = CASE WHEN ${unchanged} THEN notified_at END,
          notified_by = CASE WHEN ${unchanged} THEN notified_by END
          WHERE id = $5 RETURNING *`,
        [scheduleId, enrollmentId, status, clean(note), id]);
      });
    },
    // userId null là hoàn tác. COALESCE giữ người và giờ báo đầu tiên khi hai quản lý cùng bấm.
    async setAbsenceNotified(id, userId) {
      const assignment = userId === null
        ? "notified_at = NULL, notified_by = NULL"
        : "notified_at = COALESCE(notified_at, CURRENT_TIMESTAMP), notified_by = COALESCE(notified_by, $2)";
      const row = await one(db, `UPDATE attendance_records SET ${assignment}
        WHERE id = $1 AND status = 'ABSENT' RETURNING *`, userId === null ? [id] : [id, userId]);
      if (row) return row;
      if (!await one(db, "SELECT id FROM attendance_records WHERE id = $1", [id])) return undefined;
      throw new HttpError("Chỉ báo phụ huynh khi học sinh vắng.", 409);
    },
    async attendanceRoster(scheduleId) {
      const schedule = await one(db, `SELECT schedules.id, schedules.class_id, schedules.starts_at, schedules.ends_at,
          classes.name AS class_name, substring(schedules.starts_at from 1 for 10) AS session_date,
          schedules.cancelled_at IS NOT NULL AS cancelled
        FROM schedules JOIN classes ON classes.id = schedules.class_id WHERE schedules.id = $1`, [scheduleId]);
      if (!schedule) return undefined;
      const roster = await many(db, `SELECT e.id AS enrollment_id, s.id AS student_id, s.full_name, s.contact_phone,
          a.id AS attendance_id, a.status, a.note
        FROM enrollments e JOIN students s ON s.id = e.student_id
        LEFT JOIN attendance_records a ON a.schedule_id = $1 AND a.enrollment_id = e.id
        WHERE e.class_id = $2 AND e.joined_on <= $3 AND (e.left_on IS NULL OR e.left_on >= $3)
        ORDER BY s.full_name, s.id`, [scheduleId, schedule.class_id, schedule.session_date]);
      return { schedule, roster };
    },
    async saveAttendanceSession(scheduleId, records) {
      return withTransaction(db, async (client) => {
        await lockSessionForAttendance(client, scheduleId);
        for (const record of records) {
          await assertAttendanceEligible(scheduleId, record.enrollmentId, client);
          await client.query(`INSERT INTO attendance_records(schedule_id, enrollment_id, status, note)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT(schedule_id, enrollment_id) DO UPDATE SET status = EXCLUDED.status,
              note = EXCLUDED.note, recorded_at = CURRENT_TIMESTAMP, ${keepNotice}`,
          [scheduleId, record.enrollmentId, record.status, clean(record.note)]);
        }
        return many(client, "SELECT * FROM attendance_records WHERE schedule_id = $1 ORDER BY enrollment_id", [scheduleId]);
      });
    },
    async deleteAttendance(id) {
      return changed(db, "DELETE FROM attendance_records WHERE id = $1", [id]);
    },
    async saveGrade(id, data) {
      const values = [data.enrollment_id, clean(data.title), data.score, data.max_score, data.assessed_at, clean(data.note)];
      if (id) return one(db, `UPDATE grades SET enrollment_id = $1, title = $2, score = $3, max_score = $4,
        assessed_at = $5, note = $6, updated_at = CURRENT_TIMESTAMP WHERE id = $7 RETURNING *`, [...values, id]);
      return one(db, `INSERT INTO grades(enrollment_id, title, score, max_score, assessed_at, note)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`, values);
    },
    async listPayments({ enrollmentId, month, classId } = {}) {
      const where = [];
      const params = [];
      if (enrollmentId) { params.push(enrollmentId); where.push(`payments.enrollment_id = $${params.length}`); }
      if (month) { params.push(month); where.push(`billing_month = $${params.length}`); }
      if (classId) { params.push(classId); where.push(`enrollments.class_id = $${params.length}`); }
      return many(db, `SELECT payments.*, students.full_name, classes.name AS class_name, classes.id AS class_id
        FROM payments JOIN enrollments ON enrollments.id = payments.enrollment_id
        JOIN students ON students.id = enrollments.student_id JOIN classes ON classes.id = enrollments.class_id
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY billing_month DESC, students.full_name`, params);
    },
    async generateMonthlyInvoices(classId, billingMonth) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth)) throw badRequest("Tháng học phí phải theo định dạng YYYY-MM.");
      return withTransaction(db, async (client) => {
        const classRow = await one(client, "SELECT id, name, monthly_fee_vnd FROM classes WHERE id = $1", [classId]);
        if (!classRow) throw badRequest("Không tìm thấy lớp học.");
        if (!Number.isSafeInteger(classRow.monthly_fee_vnd) || classRow.monthly_fee_vnd <= 0) {
          throw badRequest("Lớp chưa khai báo học phí tháng nên không thể tạo hoá đơn.");
        }
        const enrollments = await many(client, `SELECT id FROM enrollments
          WHERE class_id = $1 AND joined_on <= (($2 || '-01')::date + INTERVAL '1 month' - INTERVAL '1 day')::date
            AND (left_on IS NULL OR left_on >= ($2 || '-01')::date)
            AND (left_on IS NULL OR left_on >= joined_on)`, [classId, billingMonth]);
        let created = 0;
        for (const enrollment of enrollments) {
          const result = await client.query(`INSERT INTO payments(enrollment_id, billing_month, due_amount_vnd, paid_amount_vnd, status)
            VALUES ($1, $2, $3, 0, 'UNPAID')
            ON CONFLICT(enrollment_id, billing_month) DO NOTHING RETURNING id`,
          [enrollment.id, billingMonth, classRow.monthly_fee_vnd]);
          created += result.rows.length;
        }
        return { created, skipped: enrollments.length - created, dueAmount: classRow.monthly_fee_vnd, class_name: classRow.name };
      });
    },
    // previousPaid: số đã thu mà người sửa đang thấy. So ngay trong lệnh UPDATE để hai lần thu cùng lúc không ghi đè nhau.
    async savePayment(id, data, previousPaid) {
      const status = activeStatus(data.due_amount_vnd, data.paid_amount_vnd);
      const paidAt = data.paid_amount_vnd ? (data.paid_at || new Date().toISOString()) : null;
      const values = [data.enrollment_id, data.billing_month, data.due_amount_vnd, data.paid_amount_vnd, status, paidAt, clean(data.note)];
      if (id) {
        const updated = await one(db, `UPDATE payments SET enrollment_id = $1, billing_month = $2, due_amount_vnd = $3,
          paid_amount_vnd = $4, status = $5, paid_at = $6, note = $7, updated_at = CURRENT_TIMESTAMP
          WHERE id = $8 AND paid_amount_vnd = $9 RETURNING *`, [...values, id, previousPaid]);
        if (!updated && await one(db, "SELECT id FROM payments WHERE id = $1", [id])) {
          throw new HttpError("Số đã thu vừa thay đổi: có người vừa thu, hoặc lần bấm trước của bạn đã được ghi. Lần này chưa ghi thêm. Hãy xem cột Đã thu trước khi thu tiếp.", 409);
        }
        return updated;
      }
      return one(db, `INSERT INTO payments(enrollment_id, billing_month, due_amount_vnd, paid_amount_vnd, status, paid_at, note)
        VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`, values);
    },
    async deletePayment(id) {
      return changed(db, "DELETE FROM payments WHERE id = $1", [id]);
    },
    // Dữ liệu trang Hôm nay; có teacherId là xem theo giáo viên: chỉ lớp được phân công, không có buổi nghỉ cần xử lý, vắng và học phí.
    async todayOverview({ teacherId } = {}) {
      const date = today();
      const sessions = await listDaySessions({ condition: (day) => `${day} = $1`, values: [date], teacherId });
      const [nextSession] = sessions.some((session) => !session.cancelled) ? [] : await listDaySessions({
        condition: (day) => `${day} > $1 AND sc.cancelled_at IS NULL`, values: [date], teacherId, order: "sc.starts_at, sc.id LIMIT 1",
      });
      const unfinished = await listDaySessions({
        condition: (day) => `${day} < $1 AND ${day} >= $2 AND sc.cancelled_at IS NULL`, values: [date, addDays(date, -7)], teacherId,
        having: "HAVING COUNT(a.id) < COUNT(e.id)", order: "sc.starts_at DESC, sc.id DESC",
      });
      const overview = { date, sessions, next_session: nextSession ?? null, unfinished };
      if (teacherId) return overview;
      return {
        ...overview, cancellations: await listOpenCancellations(),
        absences: await listPendingAbsences(), tuition: await tuitionSummary(date),
      };
    },
    async reportOverview(month) {
      const attendance = await one(db, `SELECT SUM(CASE WHEN a.status IN ('PRESENT','LATE') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN a.status != 'EXCUSED' THEN 1 ELSE 0 END) AS eligible
        FROM attendance_records a JOIN schedules s ON s.id = a.schedule_id
        WHERE left(s.starts_at, 7) = $1`, [month]);
      const grades = await one(db, `SELECT SUM(g.score) AS score, SUM(g.max_score) AS max_score
        FROM grades g WHERE left(g.assessed_at::text, 7) = $1`, [month]);
      const payments = await one(db, `SELECT COALESCE(SUM(paid_amount_vnd), 0)::bigint AS collected,
        COALESCE(SUM(due_amount_vnd - paid_amount_vnd), 0)::bigint AS outstanding
        FROM payments WHERE billing_month = $1`, [month]);
      const activeStudents = await one(db, "SELECT COUNT(*) AS count FROM students WHERE status = 'ACTIVE'");
      const activeClasses = await one(db, "SELECT COUNT(*) AS count FROM classes WHERE is_active = TRUE");
      return {
        activeStudents: activeStudents.count,
        activeClasses: activeClasses.count,
        attendanceRate: attendance.eligible ? attendance.present / attendance.eligible : 0,
        averageScore: grades.max_score ? grades.score / grades.max_score : 0,
        collectedVnd: payments.collected,
        outstandingVnd: payments.outstanding,
      };
    },
    async reportTrends(month) {
      const months = monthRange(month);
      const revenueRows = await many(db, `SELECT billing_month AS month,
        COALESCE(SUM(due_amount_vnd), 0)::bigint AS due_vnd,
        COALESCE(SUM(paid_amount_vnd), 0)::bigint AS paid_vnd
        FROM payments WHERE billing_month BETWEEN $1 AND $2 GROUP BY billing_month`, [months[0], months.at(-1)]);
      const revenueByMonth = new Map(revenueRows.map((row) => [row.month, row]));
      const attendanceByClass = await many(db, `SELECT c.id AS class_id, c.name AS class_name,
        SUM(CASE WHEN a.status IN ('PRESENT', 'LATE') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN a.status != 'EXCUSED' THEN 1 ELSE 0 END) AS eligible
        FROM attendance_records a JOIN schedules sch ON sch.id = a.schedule_id
        JOIN classes c ON c.id = sch.class_id WHERE left(sch.starts_at, 7) = $1
        GROUP BY c.id, c.name ORDER BY c.name, c.id`, [month]);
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
