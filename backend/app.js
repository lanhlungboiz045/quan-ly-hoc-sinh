import express from "express";
import { createSession, expiredSessionCookie, hashPassword, hashSessionToken, requireAdmin, requireUser, sessionCookie, teacherClasses, verifyPassword } from "./auth.js";
import { isValidDate, toWallClock } from "./dates.js";
import { requireAssignedClass, teacherCanAccessStudent } from "./permissions.js";
import { createStore } from "./store.js";

const textFields = ["full_name", "date_of_birth", "contact_phone", "address", "notes"];
const studentPayload = (body = {}) => Object.fromEntries(textFields.map((key) => [key, typeof body[key] === "string" ? body[key].trim() : ""]));
const intId = (value) => /^\d+$/.test(String(value)) && Number(value) > 0 ? Number(value) : NaN;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

function failure(res, error) {
  if (error?.code?.startsWith("SQLITE_CONSTRAINT")) return res.status(409).json({ error: "Bản ghi đang được sử dụng hoặc vi phạm quy tắc dữ liệu." });
  if (error instanceof TypeError || error instanceof RangeError) return res.status(400).json({ error: "Dữ liệu gửi lên không hợp lệ." });
  return res.status(400).json({ error: error?.message || "Dữ liệu gửi lên không hợp lệ." });
}

function wrap(handler) {
  return async (req, res) => {
    try { await handler(req, res); } catch (error) { failure(res, error); }
  };
}

function requiredString(value, label) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label} là bắt buộc.`);
  return value.trim();
}

function validateMoney(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Số tiền phải là số nguyên VND không âm.");
}

function validateOptionalDate(value, label) {
  if (value === undefined || value === null || value === "") return;
  if (!isValidDate(value)) throw new Error(`${label} phải theo định dạng YYYY-MM-DD.`);
}

function scheduleTimes(body = {}) {
  const startsAt = toWallClock(body.starts_at);
  const endsAt = toWallClock(body.ends_at);
  if (!startsAt || !endsAt) throw new Error("Thời gian bắt đầu và kết thúc phải là ngày giờ hợp lệ.");
  if (endsAt <= startsAt) throw new Error("Thời gian kết thúc phải sau thời gian bắt đầu.");
  return { startsAt, endsAt };
}

function validateGrade(body) {
  if (!Number.isFinite(body.score) || !Number.isFinite(body.max_score) || body.max_score <= 0 || body.score < 0 || body.score > body.max_score) throw new Error("Điểm phải nằm trong khoảng từ 0 đến điểm tối đa.");
  requiredString(body.title, "Tên bài đánh giá");
  requiredString(body.assessed_at, "Ngày đánh giá");
  if (!isValidDate(body.assessed_at)) throw new Error("Ngày đánh giá phải theo định dạng YYYY-MM-DD.");
  if (!Number.isInteger(intId(body.enrollment_id))) throw new Error("Đợt ghi danh không hợp lệ.");
}

function validatePayment(body) {
  if (!Number.isInteger(intId(body.enrollment_id))) throw new Error("Đợt ghi danh không hợp lệ.");
  if (!monthPattern.test(body.billing_month || "")) throw new Error("Tháng học phí phải theo định dạng YYYY-MM.");
  validateMoney(body.due_amount_vnd);
  validateMoney(body.paid_amount_vnd);
  validateOptionalDate(body.paid_at, "Ngày thu");
  if (body.paid_amount_vnd > body.due_amount_vnd) throw new Error("Số tiền đã thu không thể lớn hơn số tiền đến hạn.");
}

function attendancePayload(body = {}) {
  const { schedule_id: scheduleId, enrollment_id: enrollmentId, status, note } = body;
  if (!Number.isInteger(intId(scheduleId)) || !Number.isInteger(intId(enrollmentId)) || !["PRESENT", "ABSENT", "LATE", "EXCUSED"].includes(status)) throw new Error("Thông tin chuyên cần không hợp lệ.");
  return { scheduleId: intId(scheduleId), enrollmentId: intId(enrollmentId), status, note };
}

export function createApp(db) {
  const app = express();
  const store = createStore(db);
  app.use(express.json({ limit: "100kb" }));

  app.post("/api/auth/login", wrap(async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const user = store.findUserByUsername(username);
    const dummy = "0".repeat(128);
    const valid = await verifyPassword(password, user?.password_hash || dummy, user?.password_salt || "classroom-login-dummy-salt");
    if (!user || !user.is_active || !valid) return res.status(401).json({ error: "Tên đăng nhập hoặc mật khẩu không đúng." });
    const session = createSession(db, user.id);
    res.set("Set-Cookie", sessionCookie(session.token, { secure: req.secure || req.get("x-forwarded-proto") === "https" }));
    // Trả về đúng hình dạng user như /api/auth/me để frontend không phải gọi thêm một vòng.
    res.json({ user: { id: user.id, username: user.username, display_name: user.display_name, role: user.role, ...(user.role === "TEACHER" ? { classes: teacherClasses(db, user.id) } : {}) } });
  }));

  app.use("/api", (req, res, next) => {
    if (req.path === "/auth/login" && req.method === "POST") return next();
    return requireUser(db)(req, res, next);
  });

  app.post("/api/auth/logout", (req, res) => {
    if (req.sessionToken) store.revokeSessionTokenHash(hashSessionToken(req.sessionToken));
    res.set("Set-Cookie", expiredSessionCookie({ secure: req.secure || req.get("x-forwarded-proto") === "https" }));
    res.status(204).end();
  });
  app.get("/api/auth/me", (req, res) => res.json({ user: req.user }));

  app.get("/api/students", wrap((req, res) => {
    const classId = req.query.classId ? intId(req.query.classId) : undefined;
    if (classId && !Number.isInteger(classId)) return res.status(400).json({ error: "Lớp học không hợp lệ." });
    if (classId && !requireAssignedClass(db, req, res, classId)) return;
    res.json(store.listStudents({ query: String(req.query.q || "").trim(), classId, teacherId: req.user.role === "TEACHER" ? req.user.id : undefined, includeInactive: req.user.role === "ADMIN" }));
  }));
  app.post("/api/students", requireAdmin, wrap((req, res) => {
    const data = studentPayload(req.body);
    requiredString(data.full_name, "Họ tên");
    validateOptionalDate(data.date_of_birth, "Ngày sinh");
    res.status(201).json(store.createStudent(data));
  }));
  const patchStudent = wrap((req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Học sinh không hợp lệ." });
    if (req.user.role === "TEACHER" && !teacherCanAccessStudent(db, req.user.id, id)) return res.status(403).json({ error: "Bạn không được phân công học sinh này." });
    const existing = store.getStudent(id);
    if (!existing) return res.status(404).json({ error: "Không tìm thấy học sinh." });
    const data = { ...existing, ...studentPayload({ ...existing, ...req.body }) };
    requiredString(data.full_name, "Họ tên");
    if (req.body?.date_of_birth !== undefined) validateOptionalDate(req.body.date_of_birth, "Ngày sinh");
    if (req.user.role === "ADMIN" && req.body?.status !== undefined) {
      if (!["ACTIVE", "INACTIVE"].includes(req.body.status)) throw new Error("Tình trạng học sinh không hợp lệ.");
      data.status = req.body.status;
    }
    const student = store.updateStudent(id, data);
    res.json(student);
  });
  app.patch("/api/students/:id", patchStudent);
  app.put("/api/students/:id", patchStudent);
  app.delete("/api/students/:id", requireAdmin, wrap((req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Học sinh không hợp lệ." });
    if (!store.deleteStudent(id)) return res.status(404).json({ error: "Không tìm thấy học sinh." });
    res.status(204).end();
  }));

  app.get("/api/users", requireAdmin, (req, res) => res.json(store.listUsers().filter((user) => user.role === "TEACHER")));
  app.post("/api/users", requireAdmin, wrap(async (req, res) => {
    const username = requiredString(req.body?.username, "Tên đăng nhập");
    const displayName = requiredString(req.body?.display_name, "Tên hiển thị");
    const password = requiredString(req.body?.password, "Mật khẩu");
    if (username.length < 3 || password.length < 10) throw new Error("Tên đăng nhập cần ít nhất 3 ký tự, mật khẩu ít nhất 10 ký tự.");
    const credentials = await hashPassword(password);
    res.status(201).json(store.createUser({ username, displayName, ...{ passwordHash: credentials.hash, passwordSalt: credentials.salt }, role: "TEACHER" }));
  }));
  app.patch("/api/users/:id", requireAdmin, wrap(async (req, res) => {
    const id = intId(req.params.id);
    const existing = store.getUser(id);
    if (!existing || existing.role !== "TEACHER") return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    let credentials = {};
    if (req.body?.password) {
      if (String(req.body.password).length < 10) throw new Error("Mật khẩu cần ít nhất 10 ký tự.");
      const hashed = await hashPassword(req.body.password);
      credentials = { passwordHash: hashed.hash, passwordSalt: hashed.salt };
    }
    res.json(store.updateTeacher(id, { username: requiredString(req.body?.username, "Tên đăng nhập"), displayName: requiredString(req.body?.display_name, "Tên hiển thị"), ...credentials }));
  }));
  app.post("/api/users/:id/unlock", requireAdmin, wrap((req, res) => {
    const id = intId(req.params.id);
    const existing = store.getUser(id);
    if (!existing || existing.role !== "TEACHER") return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    const user = store.setUserActive(id, true);
    res.json(user);
  }));
  app.post("/api/users/:id/lock", requireAdmin, wrap((req, res) => {
    const id = intId(req.params.id);
    const existing = store.getUser(id);
    if (!existing || existing.role !== "TEACHER") return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    const user = store.setUserActive(id, false);
    res.json(user);
  }));
  app.post("/api/users/:id/reset-password", requireAdmin, wrap(async (req, res) => {
    const password = requiredString(req.body?.password, "Mật khẩu");
    if (password.length < 10) throw new Error("Mật khẩu cần ít nhất 10 ký tự.");
    const credentials = await hashPassword(password);
    const user = store.resetPassword(intId(req.params.id), { passwordHash: credentials.hash, passwordSalt: credentials.salt });
    if (!user) return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    res.json(user);
  }));

  app.get("/api/classes", requireAdmin, (req, res) => res.json(store.listClasses({ includeInactive: true })));
  app.post("/api/classes", requireAdmin, wrap((req, res) => {
    const name = requiredString(req.body?.name, "Tên lớp");
    const monthlyFeeVnd = req.body?.monthly_fee_vnd ?? 0;
    validateMoney(monthlyFeeVnd);
    res.status(201).json(store.createClass({ name, description: req.body.description, monthlyFeeVnd }));
  }));
  app.patch("/api/classes/:id", requireAdmin, wrap((req, res) => {
    const monthlyFeeVnd = req.body?.monthly_fee_vnd ?? 0;
    validateMoney(monthlyFeeVnd);
    const row = store.updateClass(intId(req.params.id), { name: requiredString(req.body?.name, "Tên lớp"), description: req.body.description, monthlyFeeVnd, isActive: req.body.is_active !== false });
    if (!row) return res.status(404).json({ error: "Không tìm thấy lớp học." });
    res.json(row);
  }));
  app.put("/api/classes/:id/teachers", requireAdmin, wrap((req, res) => {
    if (!Array.isArray(req.body?.teacher_ids) || !Number.isInteger(intId(req.params.id))) throw new Error("Danh sách giáo viên không hợp lệ.");
    res.json({ teacher_ids: store.assignTeachers(intId(req.params.id), req.body.teacher_ids) });
  }));

  app.get("/api/enrollments", requireAdmin, (req, res) => res.json(store.listEnrollments({ classId: req.query.classId ? intId(req.query.classId) : undefined, studentId: req.query.studentId ? intId(req.query.studentId) : undefined })));
  app.post("/api/enrollments", requireAdmin, wrap((req, res) => {
    const classId = intId(req.body?.class_id); const studentId = intId(req.body?.student_id);
    const joinedOn = requiredString(req.body?.joined_on, "Ngày nhập học");
    if (!Number.isInteger(classId) || !Number.isInteger(studentId) || !/^\d{4}-\d{2}-\d{2}$/.test(joinedOn)) throw new Error("Thông tin xếp lớp không hợp lệ.");
    res.status(201).json(store.createEnrollment({ classId, studentId, joinedOn }));
  }));
  app.post("/api/enrollments/:id/leave", requireAdmin, wrap((req, res) => {
    const leftOn = requiredString(req.body?.left_on, "Ngày rút lớp");
    const row = store.leaveEnrollment(intId(req.params.id), leftOn);
    if (!row) return res.status(404).json({ error: "Không tìm thấy đợt ghi danh đang hoạt động." });
    res.json(row);
  }));

  app.get("/api/schedules", wrap((req, res) => {
    const classId = req.query.classId ? intId(req.query.classId) : undefined;
    if (classId && !Number.isInteger(classId)) return res.status(400).json({ error: "Lớp học không hợp lệ." });
    if (classId && !requireAssignedClass(db, req, res, classId)) return;
    res.json(store.listSchedules({ classId, teacherId: req.user.role === "TEACHER" ? req.user.id : undefined }));
  }));
  app.post("/api/schedules", wrap((req, res) => {
    const classId = intId(req.body?.class_id);
    if (!Number.isInteger(classId)) return res.status(400).json({ error: "Lớp học không hợp lệ." });
    if (!requireAssignedClass(db, req, res, classId)) return;
    const { startsAt, endsAt } = scheduleTimes(req.body);
    res.status(201).json(store.createSchedule({ ...req.body, class_id: classId, starts_at: startsAt, ends_at: endsAt }, req.user.id));
  }));
  app.patch("/api/schedules/:id", wrap((req, res) => {
    const old = store.getSchedule(intId(req.params.id));
    if (!old) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    const classId = intId(req.body?.class_id);
    if (!Number.isInteger(classId)) return res.status(400).json({ error: "Lớp học không hợp lệ." });
    if (!requireAssignedClass(db, req, res, old.class_id) || !requireAssignedClass(db, req, res, classId)) return;
    const { startsAt, endsAt } = scheduleTimes(req.body);
    if (classId !== old.class_id && store.scheduleHasAttendance(old.id)) {
      return res.status(409).json({ error: "Buổi học đã có điểm danh. Hãy xoá điểm danh của buổi này trước khi chuyển sang lớp khác." });
    }
    const row = store.updateSchedule(old.id, { ...req.body, class_id: classId, starts_at: startsAt, ends_at: endsAt });
    res.json(row);
  }));
  app.delete("/api/schedules/:id", wrap((req, res) => {
    const schedule = store.getSchedule(intId(req.params.id));
    if (!schedule) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!requireAssignedClass(db, req, res, schedule.class_id)) return;
    if (store.scheduleHasAttendance(schedule.id)) return res.status(409).json({ error: "Buổi học đã có điểm danh. Hãy xoá điểm danh của buổi này trước khi xoá buổi học." });
    if (!store.deleteSchedule(schedule.id)) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    res.status(204).end();
  }));

  app.get("/api/attendance", requireAdmin, (req, res) => res.json(store.listAttendance({ scheduleId: req.query.scheduleId ? intId(req.query.scheduleId) : undefined })));
  app.get("/api/attendance/session/:id", wrap((req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Buổi học không hợp lệ." });
    const data = store.attendanceRoster(id);
    if (!data) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!requireAssignedClass(db, req, res, data.schedule.class_id)) return;
    res.json(data);
  }));
  app.put("/api/attendance/session/:id", wrap((req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Buổi học không hợp lệ." });
    const data = store.attendanceRoster(id);
    if (!data) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!requireAssignedClass(db, req, res, data.schedule.class_id)) return;
    if (!Array.isArray(req.body?.records)) throw new Error("Danh sách điểm danh không hợp lệ.");
    if (req.body.records.length > 500) throw new Error("Một buổi học không thể có quá 500 học sinh.");
    const records = req.body.records.map((record) => {
      const enrollmentId = intId(record?.enrollment_id);
      if (!Number.isInteger(enrollmentId) || !["PRESENT", "ABSENT", "LATE", "EXCUSED"].includes(record?.status)) throw new Error("Thông tin chuyên cần không hợp lệ.");
      return { enrollmentId, status: record.status, note: record.note };
    });
    const rows = store.saveAttendanceSession(id, records);
    if (!rows) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    res.json({ records: rows });
  }));
  app.post("/api/attendance", requireAdmin, wrap((req, res) => {
    res.status(201).json(store.saveAttendance(attendancePayload(req.body)));
  }));
  app.patch("/api/attendance/:id", requireAdmin, wrap((req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Bản ghi chuyên cần không hợp lệ." });
    const row = store.updateAttendance(id, attendancePayload(req.body));
    if (!row) return res.status(404).json({ error: "Không tìm thấy chuyên cần." });
    res.json(row);
  }));
  app.delete("/api/attendance/:id", requireAdmin, wrap((req, res) => store.deleteAttendance(intId(req.params.id)) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy chuyên cần." })));

  app.get("/api/grades", requireAdmin, (req, res) => res.json(store.listGrades({ enrollmentId: req.query.enrollmentId ? intId(req.query.enrollmentId) : undefined })));
  const saveGrade = wrap((req, res) => {
    validateGrade(req.body || {});
    const row = store.saveGrade(req.params.id ? intId(req.params.id) : undefined, req.body);
    if (!row) return res.status(404).json({ error: "Không tìm thấy điểm đánh giá." });
    res.status(req.params.id ? 200 : 201).json(row);
  });
  app.post("/api/grades", requireAdmin, saveGrade);
  app.patch("/api/grades/:id", requireAdmin, saveGrade);
  app.delete("/api/grades/:id", requireAdmin, wrap((req, res) => store.deleteGrade(intId(req.params.id)) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy điểm đánh giá." })));

  app.get("/api/payments", requireAdmin, (req, res) => res.json(store.listPayments({ enrollmentId: req.query.enrollmentId ? intId(req.query.enrollmentId) : undefined, classId: req.query.classId ? intId(req.query.classId) : undefined, month: req.query.month })));
  app.post("/api/payments/generate", requireAdmin, wrap((req, res) => {
    const classId = intId(req.body?.class_id);
    const billingMonth = String(req.body?.billing_month || "");
    if (!Number.isInteger(classId)) throw new Error("Lớp học không hợp lệ.");
    if (!monthPattern.test(billingMonth)) throw new Error("Tháng học phí phải theo định dạng YYYY-MM.");
    res.status(201).json(store.generateMonthlyInvoices(classId, billingMonth));
  }));
  const savePayment = wrap((req, res) => {
    validatePayment(req.body || {});
    const row = store.savePayment(req.params.id ? intId(req.params.id) : undefined, req.body);
    if (!row) return res.status(404).json({ error: "Không tìm thấy khoản học phí." });
    res.status(req.params.id ? 200 : 201).json(row);
  });
  app.post("/api/payments", requireAdmin, savePayment);
  app.patch("/api/payments/:id", requireAdmin, savePayment);
  app.delete("/api/payments/:id", requireAdmin, wrap((req, res) => store.deletePayment(intId(req.params.id)) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy khoản học phí." })));

  app.get("/api/reports/overview", requireAdmin, wrap((req, res) => {
    const month = String(req.query.month || "");
    if (!monthPattern.test(month)) return res.status(400).json({ error: "Tháng báo cáo phải theo định dạng YYYY-MM." });
    res.json(store.reportOverview(month));
  }));
  app.use("/api", (req, res) => res.status(404).json({ error: "Không tìm thấy API." }));
  app.use((error, req, res, _next) => failure(res, error));
  return app;
}
