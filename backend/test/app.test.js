import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { localDateString } from "../dates.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

let db;
let server;
let baseUrl;
let adminCookie;

before(async () => {
  db = await createTestDatabase();
  const credentials = await hashPassword("password-test-admin-1");
  await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('admin', 'Quản lý', $1, $2, 'ADMIN')", [credentials.hash, credentials.salt]);
  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "admin", password: "password-test-admin-1" }) });
  assert.equal(login.status, 200);
  adminCookie = login.headers.get("set-cookie").split(";")[0];
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { "content-type": "application/json", cookie: adminCookie, ...options.headers },
  });
}

test("creates, finds, updates, and deletes a student", async () => {
  const created = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Nguyễn Minh An", contact_phone: "0901234567" }),
  });
  assert.equal(created.status, 201);
  const student = await created.json();
  assert.equal(student.full_name, "Nguyễn Minh An");
  assert.equal(student.contact_phone, "0901234567");
  assert.ok(student.id);

  const found = await request("/api/students?q=Minh");
  assert.equal(found.status, 200);
  assert.equal((await found.json()).length, 1);

  const updated = await request(`/api/students/${student.id}`, {
    method: "PUT",
    body: JSON.stringify({ full_name: "Nguyễn Minh Anh" }),
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).full_name, "Nguyễn Minh Anh");

  const deleted = await request(`/api/students/${student.id}`, { method: "DELETE" });
  assert.equal(deleted.status, 204);
  assert.deepEqual(await (await request("/api/students")).json(), []);
});

test("rejects blank name and missing students", async () => {
  const invalid = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "   " }),
  });
  assert.equal(invalid.status, 400);

  const missingUpdate = await request("/api/students/999", {
    method: "PUT",
    body: JSON.stringify({ full_name: "Không có" }),
  });
  assert.equal(missingUpdate.status, 404);

  const missingDelete = await request("/api/students/999", { method: "DELETE" });
  assert.equal(missingDelete.status, 404);
});

test("finds Vietnamese names without changing records", async () => {
  const created = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Trần Ánh Dương", parent_phone: "0987654321" }),
  });
  const student = await created.json();

  const found = await request("/api/students?q=%C3%A1nh");
  assert.equal((await found.json())[0].id, student.id);

  const all = await (await request("/api/students")).json();
  assert.equal(all.find((row) => row.id === student.id).full_name, "Trần Ánh Dương");
});

test("requires authentication and limits teachers to assigned students and admin routes", async () => {
  const missing = await fetch(`${baseUrl}/api/students`);
  assert.equal(missing.status, 401);

  const teacherCredentials = await hashPassword("password-test-teacher-1");
  const store = createStore(db);
  const teacher = await store.createUser({ username: "teacher", displayName: "Giáo viên", passwordHash: teacherCredentials.hash, passwordSalt: teacherCredentials.salt, role: "TEACHER" });
  const classA = await store.createClass({ name: "Toán 8" });
  const classB = await store.createClass({ name: "Văn 8" });
  const studentA = await store.createStudent({ full_name: "Học sinh lớp Toán", contact_phone: "", address: "", notes: "" });
  const studentB = await store.createStudent({ full_name: "Học sinh lớp Văn", contact_phone: "", address: "", notes: "" });
  await store.createEnrollment({ classId: classA.id, studentId: studentA.id, joinedOn: "2026-01-01" });
  await store.createEnrollment({ classId: classB.id, studentId: studentB.id, joinedOn: "2026-01-01" });
  await store.assignTeachers(classA.id, [teacher.id]);

  const login = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "teacher", password: "password-test-teacher-1" }) });
  assert.equal(login.status, 200);
  const teacherCookie = login.headers.get("set-cookie").split(";")[0];
  const students = await fetch(`${baseUrl}/api/students`, { headers: { cookie: teacherCookie } });
  assert.deepEqual((await students.json()).map((student) => student.id), [studentA.id]);
  const outside = await fetch(`${baseUrl}/api/students/${studentB.id}`, { method: "PATCH", headers: { "content-type": "application/json", cookie: teacherCookie }, body: JSON.stringify({ full_name: "Không được sửa" }) });
  assert.equal(outside.status, 403);
  const adminRoute = await fetch(`${baseUrl}/api/users`, { headers: { cookie: teacherCookie } });
  assert.equal(adminRoute.status, 403);
  const importClassRoute = await fetch(`${baseUrl}/api/classes/import`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: teacherCookie },
    body: JSON.stringify({ name: "Lớp giáo viên không được nhập", grade_level: 9, students: [{ full_name: "Học sinh" }] }),
  });
  assert.equal(importClassRoute.status, 403);

  const logout = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: { cookie: teacherCookie } });
  assert.equal(logout.status, 204);
  const expired = await fetch(`${baseUrl}/api/students`, { headers: { cookie: teacherCookie } });
  assert.equal(expired.status, 401);
});

test("teachers can create and edit schedules only inside assigned classes", async () => {
  const credentials = await hashPassword("password-test-schedule-1");
  const store = createStore(db);
  const teacher = await store.createUser({ username: "teacher2", displayName: "Giáo viên 2", passwordHash: credentials.hash, passwordSalt: credentials.salt, role: "TEACHER" });
  const assigned = await store.createClass({ name: "Lý 8" });
  const outside = await store.createClass({ name: "Sử 8" });
  await store.assignTeachers(assigned.id, [teacher.id]);
  const login = await fetch(baseUrl + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "teacher2", password: "password-test-schedule-1" }) });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const create = async (classId) => fetch(baseUrl + "/api/schedules", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ class_id: classId, starts_at: "2026-12-10T09:00:00.000Z", ends_at: "2026-12-10T10:00:00.000Z" }) });
  assert.equal((await create(outside.id)).status, 403);
  const created = await create(assigned.id);
  assert.equal(created.status, 201);
  const schedule = await created.json();
  const listed = await fetch(baseUrl + "/api/schedules", { headers: { cookie } });
  assert.deepEqual((await listed.json()).map((row) => row.id), [schedule.id]);
  const crossClassUpdate = await fetch(baseUrl + "/api/schedules/" + schedule.id, { method: "PATCH", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ class_id: outside.id, starts_at: "2026-12-10T09:00:00.000Z", ends_at: "2026-12-10T10:00:00.000Z" }) });
  assert.equal(crossClassUpdate.status, 403);
});

test("admin-only teacher actions cannot mutate admin accounts", async () => {
  const store = createStore(db);
  const anotherAdmin = await store.createUser({ username: "admin2", displayName: "Quản lý 2", passwordHash: "hash", passwordSalt: "salt", role: "ADMIN" });
  const response = await fetch(baseUrl + "/api/users/" + anotherAdmin.id + "/lock", { method: "POST", headers: { cookie: adminCookie } });
  assert.equal(response.status, 404);
  assert.equal((await store.getUser(anotherAdmin.id)).is_active, true);
  const missingClass = await fetch(baseUrl + "/api/classes/999/teachers", { method: "PUT", headers: { "content-type": "application/json", cookie: adminCookie }, body: JSON.stringify({ teacher_ids: [] }) });
  assert.equal(missingClass.status, 400);
});

test("stores the extended student profile fields from Excel imports and forms", async () => {
  const created = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({
      full_name: "Học sinh hồ sơ mở rộng",
      grade_level: 9,
      call_name: "Mở",
      gender: "nữ",
      date_of_birth: "2012-07-10",
      contact_phone: "0912345678",
      address: "Tân Mẫu",
      school_class: "9A2",
      school_name: "Bình Mẫu - CH",
      parent_name: "Nguyễn Văn Phụ Huynh",
      registered_subjects: "Toán, Văn",
      notes: "Ghi chú mở rộng",
    }),
  });
  assert.equal(created.status, 201);
  const student = await created.json();
  assert.deepEqual(
    {
      call_name: student.call_name,
      gender: student.gender,
      school_class: student.school_class,
      school_name: student.school_name,
      parent_name: student.parent_name,
      registered_subjects: student.registered_subjects,
    },
    {
      call_name: "Mở",
      gender: "Nữ",
      school_class: "9A2",
      school_name: "Bình Mẫu - CH",
      parent_name: "Nguyễn Văn Phụ Huynh",
      registered_subjects: "Toán, Văn",
    },
  );

  const updated = await request(`/api/students/${student.id}`, {
    method: "PATCH",
    body: JSON.stringify({ full_name: student.full_name, call_name: "Tên gọi mới" }),
  });
  assert.equal(updated.status, 200);
  const patched = await updated.json();
  assert.equal(patched.call_name, "Tên gọi mới");
  assert.equal(patched.school_name, "Bình Mẫu - CH");
  assert.equal(patched.registered_subjects, "Toán, Văn");
  const searched = await request("/api/students?q=Ph%E1%BB%A5%20Huynh");
  assert.ok((await searched.json()).some((row) => row.id === student.id));

  const deleted = await request(`/api/students/${student.id}`, { method: "DELETE" });
  assert.equal(deleted.status, 204);
});

test("imports a class with students, reuses existing profiles and enrolls everyone idempotently", async () => {
  const existing = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Học sinh đã có hồ sơ lớp nhập", grade_level: 9, contact_phone: "0900000009" }),
  });
  assert.equal(existing.status, 201);
  const existingStudent = await existing.json();

  const inactive = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Học sinh nghỉ lớp nhập", grade_level: 9 }),
  });
  const inactiveStudent = await inactive.json();
  assert.equal((await request(`/api/students/${inactiveStudent.id}`, {
    method: "PATCH",
    body: JSON.stringify({ full_name: inactiveStudent.full_name, status: "INACTIVE" }),
  })).status, 200);

  const wrongGrade = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Học sinh khác khối lớp nhập", grade_level: 8 }),
  });
  const wrongGradeStudent = await wrongGrade.json();

  const payload = {
    name: "Văn 9A2 Nhập Excel",
    grade_level: 9,
    students: [
      {
        full_name: "Nguyễn Văn Học Sinh Mới",
        call_name: "Mới",
        gender: "Nữ",
        date_of_birth: "2012-07-10",
        contact_phone: "0912345678",
        address: "Tân Mẫu",
        school_class: "9A2",
        school_name: "Bình Mẫu - CH",
        parent_name: "Nguyễn Văn Bố",
        registered_subjects: "Văn",
        notes: "Ghi chú lớp",
      },
      {
        full_name: "Học sinh đã có hồ sơ lớp nhập",
        call_name: "Có",
        gender: "Nam",
        contact_phone: "0911222333",
        school_class: "9A1",
        school_name: "Bình Mẫu - CH",
        parent_name: "Trần Thị Mẹ",
        registered_subjects: "Văn",
      },
      { full_name: "Nguyễn Văn Học Sinh Mới" },
      { full_name: "Học sinh nghỉ lớp nhập" },
      { full_name: "Học sinh khác khối lớp nhập" },
    ],
  };

  const importedResponse = await request("/api/classes/import", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  assert.equal(importedResponse.status, 201);
  const imported = await importedResponse.json();
  assert.equal(imported.created, true);
  assert.equal(imported.class.name, payload.name);
  assert.equal(imported.class.grade_level, 9);
  assert.equal(imported.imported, 1);
  assert.equal(imported.existing, 1);
  assert.equal(imported.enrolled, 2);
  assert.equal(imported.alreadyEnrolled, 0);
  assert.deepEqual(imported.skipped.map((item) => item.full_name), [
    "Nguyễn Văn Học Sinh Mới",
    "Học sinh nghỉ lớp nhập",
    "Học sinh khác khối lớp nhập",
  ]);
  assert.match(imported.skipped[0].reason, /trùng/i);
  assert.match(imported.skipped[1].reason, /nghỉ học/i);
  assert.match(imported.skipped[2].reason, /khối 8/i);

  const classes = await (await request("/api/classes")).json();
  const classRow = classes.find((row) => row.id === imported.class.id);
  assert.equal(classRow.student_count, 2);
  const roster = await (await request(`/api/students?classId=${imported.class.id}`)).json();
  assert.deepEqual(roster.map((row) => row.full_name).sort(), [
    "Học sinh đã có hồ sơ lớp nhập",
    "Nguyễn Văn Học Sinh Mới",
  ]);
  const newStudent = roster.find((row) => row.full_name === "Nguyễn Văn Học Sinh Mới");
  assert.deepEqual(
    {
      call_name: newStudent.call_name,
      gender: newStudent.gender,
      date_of_birth: newStudent.date_of_birth,
      contact_phone: newStudent.contact_phone,
      address: newStudent.address,
      school_class: newStudent.school_class,
      school_name: newStudent.school_name,
      parent_name: newStudent.parent_name,
      registered_subjects: newStudent.registered_subjects,
      notes: newStudent.notes,
      grade_level: newStudent.grade_level,
    },
    {
      call_name: "Mới",
      gender: "Nữ",
      date_of_birth: "2012-07-10",
      contact_phone: "0912345678",
      address: "Tân Mẫu",
      school_class: "9A2",
      school_name: "Bình Mẫu - CH",
      parent_name: "Nguyễn Văn Bố",
      registered_subjects: "Văn",
      notes: "Ghi chú lớp",
      grade_level: 9,
    },
  );
  const updatedExisting = roster.find((row) => row.id === existingStudent.id);
  assert.equal(updatedExisting.call_name, "Có");
  assert.equal(updatedExisting.contact_phone, "0911222333");
  assert.equal(updatedExisting.school_class, "9A1");
  assert.equal(updatedExisting.registered_subjects, "Văn");
  const allStudents = await (await request("/api/students?q=")).json();
  assert.ok(!allStudents.find((row) => row.id === inactiveStudent.id).classes.some((item) => item.id === imported.class.id));
  assert.ok(!allStudents.find((row) => row.id === wrongGradeStudent.id).classes.some((item) => item.id === imported.class.id));

  const repeatedResponse = await request("/api/classes/import", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  assert.equal(repeatedResponse.status, 201);
  const repeated = await repeatedResponse.json();
  assert.equal(repeated.created, false);
  assert.equal(repeated.class.id, imported.class.id);
  assert.equal(repeated.imported, 0);
  assert.equal(repeated.existing, 2);
  assert.equal(repeated.enrolled, 0);
  assert.equal(repeated.alreadyEnrolled, 2);
  const classesAfter = await (await request("/api/classes")).json();
  assert.equal(classesAfter.find((row) => row.id === imported.class.id).student_count, 2);

  const wrongGradeClass = await request("/api/classes", {
    method: "POST",
    body: JSON.stringify({ name: "Lớp khối 8 nhập Excel", grade_level: 8 }),
  });
  assert.equal(wrongGradeClass.status, 201);
  const mismatch = await request("/api/classes/import", {
    method: "POST",
    body: JSON.stringify({ name: "Lớp khối 8 nhập Excel", grade_level: 9, students: [{ full_name: "Học sinh không hợp lệ" }] }),
  });
  assert.equal(mismatch.status, 400);

  const badDate = await request("/api/classes/import", {
    method: "POST",
    body: JSON.stringify({ name: "Lớp ngày lỗi", grade_level: 9, students: [{ full_name: "Học sinh", date_of_birth: "31/02/2012" }] }),
  });
  assert.equal(badDate.status, 400);
});

test("student patch retains fields omitted from request", async () => {
  const store = createStore(db);
  const student = await store.createStudent({ full_name: "Lưu thông tin", date_of_birth: "2014-05-06", contact_phone: "0909000000", address: "Hà Nội", notes: "Ghi chú" });
  const response = await request(`/api/students/${student.id}`, { method: "PATCH", body: JSON.stringify({ full_name: "Tên mới" }) });
  assert.equal(response.status, 200);
  const updated = await response.json();
  assert.equal(updated.full_name, "Tên mới");
  assert.equal(updated.contact_phone, "0909000000");
  assert.equal(updated.address, "Hà Nội");
  assert.equal(updated.notes, "Ghi chú");
});

test("marking a student inactive closes enrollment for today and removes it from future attendance and billing", async () => {
  const store = createStore(db);
  const classRow = await store.createClass({ name: "Lớp học sinh nghỉ", monthlyFeeVnd: 100000 });
  const student = await store.createStudent({ full_name: "Học sinh nghỉ học" });
  const enrollment = await store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2020-01-01" });
  const today = localDateString();

  const update = await request(`/api/students/${student.id}`, {
    method: "PATCH",
    body: JSON.stringify({ full_name: student.full_name, status: "INACTIVE" }),
  });
  assert.equal(update.status, 200);
  const closed = (await store.listEnrollments({ studentId: student.id }))[0];
  assert.equal(closed.id, enrollment.id);
  assert.equal(closed.status, "INACTIVE");
  assert.equal(closed.left_on, today);

  const tomorrow = new Date(`${today}T12:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const schedule = await store.createSchedule({
    class_id: classRow.id,
    starts_at: `${localDateString(tomorrow)}T09:00:00`,
    ends_at: `${localDateString(tomorrow)}T10:00:00`,
  }, 1);
  assert.deepEqual((await store.attendanceRoster(schedule.id)).roster, []);

  const nextMonthDate = new Date(`${today.slice(0, 7)}-01T12:00:00`);
  nextMonthDate.setMonth(nextMonthDate.getMonth() + 1);
  const nextMonth = localDateString(nextMonthDate).slice(0, 7);
  const invoices = await store.generateMonthlyInvoices(classRow.id, nextMonth);
  assert.equal(invoices.created, 0);
  assert.equal(invoices.skipped, 0);
});

test("updates attendance through its item route", async () => {
  const store = createStore(db);
  const classRow = await store.createClass({ name: "Hóa 8" });
  const student = await store.createStudent({ full_name: "Học sinh chuyên cần", contact_phone: "", address: "", notes: "" });
  const enrollment = await store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-12-01" });
  const schedule = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-10T09:00:00.000Z", ends_at: "2026-12-10T10:00:00.000Z", location: "", notes: "" }, 1);
  const attendance = await store.saveAttendance({ scheduleId: schedule.id, enrollmentId: enrollment.id, status: "ABSENT" });
  const response = await request(`/api/attendance/${attendance.id}`, { method: "PATCH", body: JSON.stringify({ schedule_id: schedule.id, enrollment_id: enrollment.id, status: "PRESENT", note: "Đã sửa" }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "PRESENT");
});

test("class list exposes live student counts matching active roster after enrollment changes", async () => {
  const store = createStore(db);
  const classRow = await store.createClass({ name: "Kiểm tra sĩ số" });
  const student = await store.createStudent({ full_name: "Học sinh sĩ số" });
  const count = async () => {
    const response = await request("/api/classes");
    assert.equal(response.status, 200);
    return (await response.json()).find((row) => row.id === classRow.id).student_count;
  };
  assert.equal(await count(), 0);
  const created = await request("/api/enrollments", {
    method: "POST", body: JSON.stringify({ class_id: classRow.id, student_id: student.id, joined_on: "2026-01-01" }),
  });
  assert.equal(created.status, 201);
  const enrollment = await created.json();
  assert.equal(await count(), 1);
  const roster = await request(`/api/students?classId=${classRow.id}`);
  assert.deepEqual((await roster.json()).map((row) => row.id), [student.id]);
  const leave = await request(`/api/enrollments/${enrollment.id}/leave`, {
    method: "POST", body: JSON.stringify({ left_on: "2026-02-01" }),
  });
  assert.equal(leave.status, 200);
  assert.equal(await count(), 0);
  assert.deepEqual(await (await request(`/api/students?classId=${classRow.id}`)).json(), []);
});

test("student and class routes only accept middle-school grades 6 through 9", async () => {
  const student = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Học sinh khối 8 API", grade_level: "8" }),
  });
  assert.equal(student.status, 201);
  assert.equal((await student.json()).grade_level, 8);

  const invalidStudent = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Học sinh tiểu học API", grade_level: 5 }),
  });
  assert.equal(invalidStudent.status, 400);

  const classRow = await request("/api/classes", {
    method: "POST",
    body: JSON.stringify({ name: "Lớp khối 8 API", grade_level: 8 }),
  });
  assert.equal(classRow.status, 201);
  assert.equal((await classRow.json()).grade_level, 8);

  const invalidClass = await request("/api/classes", {
    method: "POST",
    body: JSON.stringify({ name: "Lớp THPT API", grade_level: 10 }),
  });
  assert.equal(invalidClass.status, 400);
});

test("batch enrollment requires every student to match the class grade and rolls back on mismatch", async () => {
  const store = createStore(db);
  const classRow = await store.createClass({ name: "Toán khối 8", gradeLevel: 8 });
  const first = await store.createStudent({ full_name: "Học sinh khối 8 A", grade_level: 8 });
  const second = await store.createStudent({ full_name: "Học sinh khối 8 B", grade_level: 8 });
  const wrongGrade = await store.createStudent({ full_name: "Học sinh khối 7", grade_level: 7 });

  const rejected = await request("/api/enrollments", {
    method: "POST",
    body: JSON.stringify({ class_id: classRow.id, student_ids: [first.id, wrongGrade.id], joined_on: "2026-03-01" }),
  });
  assert.equal(rejected.status, 400);
  assert.equal((await store.listEnrollments({ classId: classRow.id })).length, 0);

  const created = await request("/api/enrollments", {
    method: "POST",
    body: JSON.stringify({ class_id: classRow.id, student_ids: [first.id, second.id], joined_on: "2026-03-01" }),
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).length, 2);
  assert.deepEqual((await store.listEnrollments({ classId: classRow.id })).map((row) => row.student_id).sort((a, b) => a - b), [first.id, second.id]);
});

test("teacher list excludes administrator accounts", async () => {
  const users = await request("/api/users");
  assert.ok((await users.json()).every((user) => user.role === "TEACHER"));
});

test("trend report validates month and is available only to admins", async () => {
  const invalidMonth = await request("/api/reports/trends?month=2026-13");
  assert.equal(invalidMonth.status, 400);
  const adminReport = await request("/api/reports/trends?month=2026-01");
  assert.equal(adminReport.status, 200);
  assert.equal((await adminReport.json()).revenue.length, 6);

  const credentials = await hashPassword("password-test-trends-1");
  const teacher = await createStore(db).createUser({
    username: "trendsteacher",
    displayName: "Giáo viên báo cáo",
    passwordHash: credentials.hash,
    passwordSalt: credentials.salt,
    role: "TEACHER",
  });
  assert.ok(teacher.id);
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "trendsteacher", password: "password-test-trends-1" }),
  });
  const teacherCookie = login.headers.get("set-cookie").split(";")[0];
  const teacherReport = await fetch(`${baseUrl}/api/reports/trends?month=2026-01`, { headers: { cookie: teacherCookie } });
  assert.equal(teacherReport.status, 403);
});

test("teachers cannot read or write users, payments, or reports APIs", async () => {
  const credentials = await hashPassword("password-test-rbac-teacher");
  const teacher = await createStore(db).createUser({
    username: "rbacteacher",
    displayName: "Giáo viên RBAC",
    passwordHash: credentials.hash,
    passwordSalt: credentials.salt,
    role: "TEACHER",
  });
  assert.ok(teacher.id);
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "rbacteacher", password: "password-test-rbac-teacher" }),
  });
  assert.equal(login.status, 200);
  const teacherCookie = login.headers.get("set-cookie").split(";")[0];
  const calls = [
    ["GET", "/api/users"],
    ["POST", "/api/users", { username: "blocked", display_name: "Bị chặn", password: "password-blocked" }],
    ["GET", "/api/payments"],
    ["POST", "/api/payments/generate", { class_id: 1, billing_month: "2026-12" }],
    ["PATCH", "/api/payments/1", {}],
    ["DELETE", "/api/payments/1"],
    ["GET", "/api/reports/overview?month=2026-12"],
    ["GET", "/api/reports/trends?month=2026-12"],
    ["POST", "/api/reports/trends", {}],
  ];

  for (const [method, path, body] of calls) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        cookie: teacherCookie,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.equal(response.status, 403, `${method} ${path}`);
  }
});

test("returns security headers and 400 for malformed IDs and month filters", async () => {
  const calls = [
    ["GET", "/api/students?classId=abc"],
    ["GET", "/api/enrollments?classId=abc"],
    ["POST", "/api/enrollments/abc/leave", { left_on: "2026-12-01" }],
    ["PATCH", "/api/classes/abc", { name: "Toán 8" }],
    ["PUT", "/api/classes/abc/teachers", { teacher_ids: [] }],
    ["PATCH", "/api/users/abc", { username: "gv1", display_name: "GV 1" }],
    ["POST", "/api/users/abc/lock"],
    ["POST", "/api/users/abc/unlock"],
    ["POST", "/api/users/abc/reset-password", { password: "valid-password-123" }],
    ["GET", "/api/schedules?classId=abc"],
    ["DELETE", "/api/schedules/abc"],
    ["GET", "/api/attendance?scheduleId=abc"],
    ["DELETE", "/api/attendance/abc"],
    ["GET", "/api/classes/abc/grades"],
    ["DELETE", "/api/classes/abc/grades"],
    ["GET", "/api/payments?month=2026-13"],
    ["GET", "/api/payments?classId=abc"],
    ["DELETE", "/api/payments/abc"],
  ];

  for (const [method, path, body] of calls) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        cookie: adminCookie,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.equal(response.status, 400, `${method} ${path}`);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.equal(response.headers.get("x-powered-by"), null);
    assert.match(response.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
  }
});

test("the old grades API is gone", async () => {
  for (const [method, path] of [["GET", "/api/grades"], ["POST", "/api/grades"], ["PATCH", "/api/grades/1"], ["DELETE", "/api/grades/1"]]) {
    const response = await fetch(`${baseUrl}${path}`, { method, headers: { cookie: adminCookie } });
    assert.equal(response.status, 404, `${method} ${path}`);
    assert.deepEqual(await response.json(), { error: "Không tìm thấy API." });
  }
});

test("login rejects attempts beyond the in-memory rate limit", async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "wrong-password" }),
    });
    assert.equal(response.status, 401);
  }

  const blocked = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "wrong-password" }),
  });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
});
