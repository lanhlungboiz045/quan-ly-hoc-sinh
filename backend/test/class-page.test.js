import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

const TODAY = "2026-12-26";
const NOW = "2026-12-26T18:00:00";

let db;
let server;
let baseUrl;
let store;
let admin;
let teacher;
let adminCookie;
let teacherCookie;
let otherTeacherCookie;

before(async () => {
  db = await createTestDatabase();
  store = createStore(db);
  admin = await createAccount("admin", "password-test-admin-1", "ADMIN");
  teacher = await createAccount("teacher", "password-test-teacher-1", "TEACHER");
  await createAccount("teacher2", "password-test-teacher-2", "TEACHER");

  server = createApp(db, { today: () => TODAY, now: () => NOW }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  adminCookie = await signIn("admin", "password-test-admin-1");
  teacherCookie = await signIn("teacher", "password-test-teacher-1");
  otherTeacherCookie = await signIn("teacher2", "password-test-teacher-2");
});

beforeEach(async () => {
  await db.query("TRUNCATE students, classes, class_teachers, enrollments, schedules, attendance_records, payments RESTART IDENTITY CASCADE");
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function createAccount(username, password, role) {
  const credentials = await hashPassword(password);
  return store.createUser({ username, displayName: username, passwordHash: credentials.hash, passwordSalt: credentials.salt, role });
}

async function signIn(username, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
  assert.equal(response.status, 200);
  return response.headers.get("set-cookie").split(";")[0];
}

const call = (path, { cookie = adminCookie, method = "GET", body } = {}) => fetch(`${baseUrl}/api/classes${path}`, {
  method, headers: { cookie, ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body),
});

async function get(path, cookie) {
  const response = await call(path, { cookie });
  assert.equal(response.status, 200);
  return response.json();
}

async function addClass(name, { assigned = true } = {}) {
  const classRow = await store.createClass({ name, monthlyFeeVnd: 500000, gradeLevel: 9 });
  if (assigned) await store.assignTeachers(classRow.id, [teacher.id]);
  return classRow;
}

async function addStudent(classRow, name, joinedOn = "2026-12-01") {
  const student = await store.createStudent({ full_name: name });
  return store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn });
}

const rejoin = (classRow, enrollment, joinedOn) => store.createEnrollment({ classId: classRow.id, studentId: enrollment.student_id, joinedOn });

const addSession = (classRow, date, { from = "17:30", to = "19:00", location = "" } = {}) => store.createSchedule({
  class_id: classRow.id, starts_at: `${date}T${from}:00`, ends_at: `${date}T${to}:00`, location, notes: "",
}, admin.id);

const mark = (session, enrollment, status = "PRESENT") => store.saveAttendance({ scheduleId: session.id, enrollmentId: enrollment.id, status });

const invoice = (enrollment, { month = "2026-12", paid = 0 } = {}) => store.savePayment(null, {
  enrollment_id: enrollment.id, billing_month: month, due_amount_vnd: 500000, paid_amount_vnd: paid,
});

test("teachers list only assigned classes, including locked ones, without the fee", async () => {
  await addClass("Toán 9A");
  const locked = await addClass("Văn 9A");
  await store.updateClass(locked.id, { name: locked.name, monthlyFeeVnd: 500000, isActive: false });
  await addClass("Lý 9A", { assigned: false });

  const rows = await get("", teacherCookie);
  assert.deepEqual(rows.map((row) => row.name), ["Toán 9A", "Văn 9A"]);
  assert.ok(rows.every((row) => !("monthly_fee_vnd" in row)));
  assert.equal(rows[1].is_active, false);

  const all = await get("");
  assert.equal(all.length, 3);
  assert.ok(all.every((row) => row.monthly_fee_vnd === 500000));
});

test("class detail hides money from teachers and counts owing students for admins", async () => {
  const math = await addClass("Toán 9A");
  const other = await addClass("Văn 9A");
  const owing = await addStudent(math, "Em còn nợ");
  const paid = await addStudent(math, "Em đã đóng");
  await invoice(owing);
  await invoice(owing, { month: "2026-11" });
  await invoice(paid, { paid: 500000 });
  await invoice(await addStudent(other, "Em nợ lớp khác"));

  const forTeacher = await get(`/${math.id}`, teacherCookie);
  assert.ok(!("monthly_fee_vnd" in forTeacher) && !("tuition" in forTeacher));
  assert.deepEqual(forTeacher, {
    id: math.id, name: "Toán 9A", description: "", grade_level: 9, is_active: true, student_count: 2,
    teachers: [{ id: teacher.id, display_name: "teacher" }], next_session: null, attendance_session_id: null,
  });

  const forAdmin = await get(`/${math.id}`);
  assert.equal(forAdmin.monthly_fee_vnd, 500000);
  assert.deepEqual(forAdmin.tuition, { month: "2026-12", students_owing: 1, has_invoices: true });

  const empty = await addClass("Lý 9A");
  assert.deepEqual((await get(`/${empty.id}`)).tuition, { month: "2026-12", students_owing: 0, has_invoices: false });
});

test("next session skips a session that already ended today", async () => {
  const math = await addClass("Toán 9A");
  await addSession(math, TODAY, { from: "08:00", to: "09:30" });
  const next = await addSession(math, "2026-12-29", { location: "Phòng 1" });
  await addSession(math, "2026-12-31");
  await addSession(await addClass("Văn 9A"), "2026-12-27");

  assert.deepEqual((await get(`/${math.id}`)).next_session, {
    id: next.id, starts_at: "2026-12-29T17:30:00", ends_at: "2026-12-29T19:00:00", location: "Phòng 1",
  });
});

test("attendance button prefers today's unfinished session, then the latest past one", async () => {
  const math = await addClass("Toán 9A");
  const enrollment = await addStudent(math, "Nguyễn Văn An");
  const buttonSession = async () => (await get(`/${math.id}`, teacherCookie)).attendance_session_id;

  await addSession(math, "2026-12-29");
  assert.equal(await buttonSession(), null);

  await addSession(math, "2026-12-20");
  const latestPast = await addSession(math, "2026-12-24");
  assert.equal(await buttonSession(), latestPast.id);

  const morning = await addSession(math, TODAY, { from: "08:00", to: "09:30" });
  const afternoon = await addSession(math, TODAY, { from: "14:00", to: "15:30" });
  const evening = await addSession(math, TODAY, { from: "19:30", to: "21:00" });
  await mark(morning, enrollment);
  assert.equal(await buttonSession(), afternoon.id);

  await mark(afternoon, enrollment);
  await mark(evening, enrollment);
  assert.equal(await buttonSession(), evening.id);
});

test("monthly attendance merges two enrollments of one student into one row", async () => {
  const math = await addClass("Toán 9A");
  const first = await addStudent(math, "Nguyễn Văn An");
  const s5 = await addSession(math, "2026-12-05");
  await mark(s5, first, "ABSENT");
  await store.leaveEnrollment(first.id, "2026-12-10");
  await addSession(math, "2026-12-15");
  const second = await rejoin(math, first, "2026-12-20");
  const s22 = await addSession(math, "2026-12-22");
  await mark(s22, second);

  const body = await get(`/${math.id}/attendance?month=2026-12`, teacherCookie);
  assert.equal(body.students.length, 1);
  assert.deepEqual(body.students[0], {
    student_id: first.student_id, full_name: "Nguyễn Văn An", left_on: null,
    statuses: { [s5.id]: "ABSENT", [s22.id]: "PRESENT" },
  });
});

test("monthly attendance takes the active enrollment, else the newest, when both cover a session", async () => {
  const math = await addClass("Toán 9A");
  const session = await addSession(math, "2026-12-10");

  const activeFirst = await addStudent(math, "An");
  await mark(session, activeFirst, "ABSENT");
  await store.leaveEnrollment(activeFirst.id, "2026-12-10");
  await mark(session, await rejoin(math, activeFirst, "2026-12-10"), "LATE");

  const bothLeft = await addStudent(math, "Bình");
  await mark(session, bothLeft, "ABSENT");
  await store.leaveEnrollment(bothLeft.id, "2026-12-10");
  const newest = await rejoin(math, bothLeft, "2026-12-10");
  await mark(session, newest, "EXCUSED");
  await store.leaveEnrollment(newest.id, "2026-12-12");

  // Lượt đã điểm danh ở đợt cũ không bị đợt mới chưa điểm danh che mất.
  const markedBefore = await addStudent(math, "Chi");
  await mark(session, markedBefore, "PRESENT");
  await store.leaveEnrollment(markedBefore.id, "2026-12-10");
  await rejoin(math, markedBefore, "2026-12-10");

  const { students } = await get(`/${math.id}/attendance?month=2026-12`);
  assert.deepEqual(students.map((row) => [row.full_name, row.left_on, row.statuses[session.id]]), [
    ["An", null, "LATE"],
    ["Bình", "2026-12-12", "EXCUSED"],
    ["Chi", null, "PRESENT"],
  ]);
});

test("monthly attendance prefers the active enrollment over a newer inactive one", async () => {
  const math = await addClass("Toán 9A");
  const session = await addSession(math, "2026-12-10");
  const active = await addStudent(math, "An");
  await mark(session, active, "LATE");
  // API không tạo được đợt đã rút mới hơn đợt đang học, nên chèn thẳng.
  const { rows } = await db.query(`INSERT INTO enrollments(class_id, student_id, status, joined_on, left_on)
    VALUES ($1, $2, 'INACTIVE', '2026-12-05', '2026-12-15') RETURNING id`, [math.id, active.student_id]);
  await db.query("INSERT INTO attendance_records(schedule_id, enrollment_id, status) VALUES ($1, $2, 'ABSENT')", [session.id, rows[0].id]);

  const { students } = await get(`/${math.id}/attendance?month=2026-12`);
  assert.deepEqual(students.map((row) => [row.left_on, row.statuses[session.id]]), [[null, "LATE"]]);
});

test("monthly attendance marks unrecorded sessions with an empty status", async () => {
  const math = await addClass("Toán 9A");
  const binh = await addStudent(math, "Trần Thị Bình");
  const an = await addStudent(math, "Nguyễn Văn An");
  await addStudent(math, "Em vào sau", "2026-12-31");
  const later = await addSession(math, "2026-12-30");
  const earlier = await addSession(math, "2026-12-02", { from: "00:30", to: "01:30" });
  await addSession(math, "2026-11-30");
  await addSession(math, "2027-01-01");
  await mark(earlier, an);

  assert.deepEqual(await get(`/${math.id}/attendance?month=2026-12`), {
    month: "2026-12",
    sessions: [{ id: earlier.id, starts_at: "2026-12-02T00:30:00" }, { id: later.id, starts_at: "2026-12-30T17:30:00" }],
    students: [
      { student_id: an.student_id, full_name: "Nguyễn Văn An", left_on: null, statuses: { [earlier.id]: "PRESENT", [later.id]: "" } },
      { student_id: binh.student_id, full_name: "Trần Thị Bình", left_on: null, statuses: { [earlier.id]: "", [later.id]: "" } },
    ],
  });
  assert.deepEqual(await get(`/${math.id}/attendance?month=2026-10`), { month: "2026-10", sessions: [], students: [] });
});

test("class sessions carry roster and marked counts, newest first", async () => {
  const math = await addClass("Toán 9A");
  const enrollment = await addStudent(math, "Nguyễn Văn An");
  await addStudent(math, "Em vào sau", "2026-12-28");
  const past = await addSession(math, "2026-12-24", { location: "Phòng 1" });
  const future = await addSession(math, "2026-12-29");
  await addSession(await addClass("Văn 9A"), "2026-12-25");
  await mark(past, enrollment);

  const shared = {
    class_id: math.id, class_name: "Toán 9A", notes: "", cancelled: false, cancelled_by_name: null, cancel_notified: false,
    makeup_skipped: false, makeup: null, makeup_for: null,
  };
  assert.deepEqual(await get(`/${math.id}/sessions`, teacherCookie), {
    date: TODAY,
    sessions: [
      { id: future.id, ...shared, starts_at: "2026-12-29T17:30:00", ends_at: "2026-12-29T19:00:00", location: "", student_count: 2, marked_count: 0, record_count: 0 },
      { id: past.id, ...shared, starts_at: "2026-12-24T17:30:00", ends_at: "2026-12-24T19:00:00", location: "Phòng 1", student_count: 1, marked_count: 1, record_count: 1 },
    ],
  });
});

test("cancelled sessions leave the attendance button, next session and monthly attendance", async () => {
  const math = await addClass("Toán 9A");
  const enrollment = await addStudent(math, "Nguyễn Văn An");
  const taught = await addSession(math, "2026-12-22");
  const past = await addSession(math, "2026-12-24");
  const current = await addSession(math, TODAY, { from: "19:30", to: "21:00" });
  const next = await addSession(math, "2026-12-29");
  await mark(taught, enrollment);
  for (const session of [past, current]) await store.cancel(session.id, admin.id);

  const detail = await get(`/${math.id}`);
  assert.equal(detail.attendance_session_id, taught.id);
  assert.equal(detail.next_session.id, next.id);
  const { sessions, students } = await get(`/${math.id}/attendance?month=2026-12`);
  assert.deepEqual(sessions.map((session) => session.id), [taught.id, next.id]);
  assert.deepEqual(students.map((row) => row.statuses), [{ [taught.id]: "PRESENT", [next.id]: "" }]);
  assert.equal((await get(`/${math.id}/sessions`)).sessions.length, 4);
});

test("class page endpoints reject other classes, unknown classes and bad months", async () => {
  const math = await addClass("Toán 9A");
  await addStudent(math, "Nguyễn Văn An");
  const paths = (id) => [`/${id}`, `/${id}/roster`, `/${id}/sessions`, `/${id}/attendance?month=2026-12`];

  for (const path of paths(math.id)) {
    assert.equal((await call(path, { cookie: teacherCookie })).status, 200, path);
    assert.equal((await call(path, { cookie: otherTeacherCookie })).status, 403, path);
  }
  for (const path of paths(999999)) {
    for (const cookie of [adminCookie, teacherCookie]) {
      const response = await call(path, { cookie });
      assert.equal(response.status, 404, path);
      assert.deepEqual(await response.json(), { error: "Không tìm thấy lớp học." });
    }
  }
  for (const query of ["?month=2026-13", "?month=2026-1", "", "?month=2026-12&month=2026-11"]) {
    const response = await call(`/${math.id}/attendance${query}`);
    assert.equal(response.status, 400, query);
    assert.deepEqual(await response.json(), { error: "Tháng phải theo định dạng YYYY-MM." });
  }
});

test("teachers still cannot change the class or its roster", async () => {
  const math = await addClass("Toán 9A");
  const changes = [
    ["POST", "", { name: "Lớp mới" }],
    ["PATCH", `/${math.id}`, { name: "Đổi tên" }],
    ["POST", `/${math.id}/roster`, { full_name: "Em mới" }],
    ["PUT", `/${math.id}/teachers`, { teacher_ids: [] }],
  ];
  for (const [method, path, body] of changes) {
    assert.equal((await call(path, { cookie: teacherCookie, method, body })).status, 403, `${method} ${path}`);
  }
});
