import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createDatabase } from "../db.js";
import { createStore } from "../store.js";

let db;
let server;
let baseUrl;
let adminCookie;

before(async () => {
  db = createDatabase(":memory:");
  const credentials = await hashPassword("password-test-admin-1");
  db.prepare("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('admin', 'Quản lý', ?, ?, 'ADMIN')").run(credentials.hash, credentials.salt);
  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "admin", password: "password-test-admin-1" }) });
  assert.equal(login.status, 200);
  adminCookie = login.headers.get("set-cookie").split(";")[0];
});

after(() => {
  server.close();
  db.close();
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
  const teacher = store.createUser({ username: "teacher", displayName: "Giáo viên", passwordHash: teacherCredentials.hash, passwordSalt: teacherCredentials.salt, role: "TEACHER" });
  const classA = store.createClass({ name: "Toán 8" });
  const classB = store.createClass({ name: "Văn 8" });
  const studentA = store.createStudent({ full_name: "Học sinh lớp Toán", contact_phone: "", address: "", notes: "" });
  const studentB = store.createStudent({ full_name: "Học sinh lớp Văn", contact_phone: "", address: "", notes: "" });
  store.createEnrollment({ classId: classA.id, studentId: studentA.id, joinedOn: "2026-01-01" });
  store.createEnrollment({ classId: classB.id, studentId: studentB.id, joinedOn: "2026-01-01" });
  store.assignTeachers(classA.id, [teacher.id]);

  const login = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "teacher", password: "password-test-teacher-1" }) });
  assert.equal(login.status, 200);
  const teacherCookie = login.headers.get("set-cookie").split(";")[0];
  const students = await fetch(`${baseUrl}/api/students`, { headers: { cookie: teacherCookie } });
  assert.deepEqual((await students.json()).map((student) => student.id), [studentA.id]);
  const outside = await fetch(`${baseUrl}/api/students/${studentB.id}`, { method: "PATCH", headers: { "content-type": "application/json", cookie: teacherCookie }, body: JSON.stringify({ full_name: "Không được sửa" }) });
  assert.equal(outside.status, 403);
  const adminRoute = await fetch(`${baseUrl}/api/users`, { headers: { cookie: teacherCookie } });
  assert.equal(adminRoute.status, 403);

  const logout = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: { cookie: teacherCookie } });
  assert.equal(logout.status, 204);
  const expired = await fetch(`${baseUrl}/api/students`, { headers: { cookie: teacherCookie } });
  assert.equal(expired.status, 401);
});

test("teachers can create and edit schedules only inside assigned classes", async () => {
  const credentials = await hashPassword("password-test-schedule-1");
  const store = createStore(db);
  const teacher = store.createUser({ username: "teacher2", displayName: "Giáo viên 2", passwordHash: credentials.hash, passwordSalt: credentials.salt, role: "TEACHER" });
  const assigned = store.createClass({ name: "Lý 8" });
  const outside = store.createClass({ name: "Sử 8" });
  store.assignTeachers(assigned.id, [teacher.id]);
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
  const anotherAdmin = store.createUser({ username: "admin2", displayName: "Quản lý 2", passwordHash: "hash", passwordSalt: "salt", role: "ADMIN" });
  const response = await fetch(baseUrl + "/api/users/" + anotherAdmin.id + "/lock", { method: "POST", headers: { cookie: adminCookie } });
  assert.equal(response.status, 404);
  assert.equal(store.getUser(anotherAdmin.id).is_active, 1);
  const missingClass = await fetch(baseUrl + "/api/classes/999/teachers", { method: "PUT", headers: { "content-type": "application/json", cookie: adminCookie }, body: JSON.stringify({ teacher_ids: [] }) });
  assert.equal(missingClass.status, 400);
});

test("student patch retains fields omitted from request", async () => {
  const store = createStore(db);
  const student = store.createStudent({ full_name: "Lưu thông tin", date_of_birth: "2014-05-06", contact_phone: "0909000000", address: "Hà Nội", notes: "Ghi chú" });
  const response = await request(`/api/students/${student.id}`, { method: "PATCH", body: JSON.stringify({ full_name: "Tên mới" }) });
  assert.equal(response.status, 200);
  const updated = await response.json();
  assert.equal(updated.full_name, "Tên mới");
  assert.equal(updated.contact_phone, "0909000000");
  assert.equal(updated.address, "Hà Nội");
  assert.equal(updated.notes, "Ghi chú");
});

test("updates attendance through its item route", async () => {
  const store = createStore(db);
  const classRow = store.createClass({ name: "Hóa 8" });
  const student = store.createStudent({ full_name: "Học sinh chuyên cần", contact_phone: "", address: "", notes: "" });
  const enrollment = store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-12-01" });
  const schedule = store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-10T09:00:00.000Z", ends_at: "2026-12-10T10:00:00.000Z", location: "", notes: "" }, 1);
  const attendance = store.saveAttendance({ scheduleId: schedule.id, enrollmentId: enrollment.id, status: "ABSENT" });
  const response = await request(`/api/attendance/${attendance.id}`, { method: "PATCH", body: JSON.stringify({ schedule_id: schedule.id, enrollment_id: enrollment.id, status: "PRESENT", note: "Đã sửa" }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "PRESENT");
});

test("class list exposes live student counts matching active roster after enrollment changes", async () => {
  const store = createStore(db);
  const classRow = store.createClass({ name: "Kiểm tra sĩ số" });
  const student = store.createStudent({ full_name: "Học sinh sĩ số" });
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
  const classRow = store.createClass({ name: "Toán khối 8", gradeLevel: 8 });
  const first = store.createStudent({ full_name: "Học sinh khối 8 A", grade_level: 8 });
  const second = store.createStudent({ full_name: "Học sinh khối 8 B", grade_level: 8 });
  const wrongGrade = store.createStudent({ full_name: "Học sinh khối 7", grade_level: 7 });

  const rejected = await request("/api/enrollments", {
    method: "POST",
    body: JSON.stringify({ class_id: classRow.id, student_ids: [first.id, wrongGrade.id], joined_on: "2026-03-01" }),
  });
  assert.equal(rejected.status, 400);
  assert.equal(store.listEnrollments({ classId: classRow.id }).length, 0);

  const created = await request("/api/enrollments", {
    method: "POST",
    body: JSON.stringify({ class_id: classRow.id, student_ids: [first.id, second.id], joined_on: "2026-03-01" }),
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).length, 2);
  assert.deepEqual(store.listEnrollments({ classId: classRow.id }).map((row) => row.student_id).sort((a, b) => a - b), [first.id, second.id]);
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
  const teacher = createStore(db).createUser({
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
