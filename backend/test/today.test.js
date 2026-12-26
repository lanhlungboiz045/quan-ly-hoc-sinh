import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

const TODAY = "2026-12-26";
// Phần của Session mà buổi học bình thường nào cũng có.
const plain = {
  notes: "", cancelled: false, cancelled_by_name: null, cancel_notified: false, makeup_skipped: false, makeup: null, makeup_for: null,
};

let db;
let server;
let baseUrl;
let store;
let admin;
let teacher;
let adminCookie;
let teacherCookie;
let idleTeacherCookie;

before(async () => {
  db = await createTestDatabase();
  store = createStore(db);
  admin = await createAccount("admin", "password-test-admin-1", "ADMIN");
  teacher = await createAccount("teacher", "password-test-teacher-1", "TEACHER");
  await createAccount("teacher2", "password-test-teacher-2", "TEACHER");

  server = createApp(db, { today: () => TODAY }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  adminCookie = await signIn("admin", "password-test-admin-1");
  teacherCookie = await signIn("teacher", "password-test-teacher-1");
  idleTeacherCookie = await signIn("teacher2", "password-test-teacher-2");
});

// Giữ tài khoản và phiên đăng nhập, xóa dữ liệu lớp học để mỗi test tự dựng dữ liệu của mình.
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

async function overview(cookie = adminCookie) {
  const response = await fetch(`${baseUrl}/api/today`, { headers: { cookie } });
  assert.equal(response.status, 200);
  return response.json();
}

const addClass = (name, monthlyFeeVnd = 500000) => store.createClass({ name, monthlyFeeVnd });

async function addStudent(classRow, name, { joinedOn = "2026-12-01", ...data } = {}) {
  const student = await store.createStudent({ full_name: name, ...data });
  return store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn });
}

const addSession = (classRow, date, time = "17:30", location = "") => store.createSchedule({
  class_id: classRow.id, starts_at: `${date}T${time}:00`, ends_at: `${date}T23:59:00`, location, notes: "",
}, admin.id);

const makeUp = (session, classRow, date) => store.createMakeup(session.id, {
  class_id: classRow.id, starts_at: `${date}T17:30:00`, ends_at: `${date}T19:00:00`, location: "", notes: "",
}, admin.id);

const mark = (session, enrollment, status = "PRESENT") => store.saveAttendance({ scheduleId: session.id, enrollmentId: enrollment.id, status });

const invoice = (enrollment, { month = "2026-12", paid = 0 } = {}) => store.savePayment(null, {
  enrollment_id: enrollment.id, billing_month: month, due_amount_vnd: 500000, paid_amount_vnd: paid,
});

const ids = (rows) => rows.map((row) => row.id);

test("quản lý thấy mọi buổi hôm nay theo giờ", async () => {
  const math = await addClass("Toán 9A");
  const literature = await addClass("Văn 9A");
  const enrollment = await addStudent(math, "Nguyễn Văn An");
  const evening = await addSession(literature, TODAY, "19:30");
  const afternoon = await addSession(math, TODAY, "17:30", "Phòng 1");
  await addSession(math, "2026-12-25");
  await addSession(math, "2026-12-27");
  await mark(afternoon, enrollment);

  const body = await overview();
  assert.equal(body.date, TODAY);
  assert.deepEqual(body.sessions, [
    { id: afternoon.id, class_id: math.id, class_name: "Toán 9A", starts_at: "2026-12-26T17:30:00", ends_at: "2026-12-26T23:59:00", location: "Phòng 1", student_count: 1, marked_count: 1, record_count: 1, ...plain },
    { id: evening.id, class_id: literature.id, class_name: "Văn 9A", starts_at: "2026-12-26T19:30:00", ends_at: "2026-12-26T23:59:00", location: "", student_count: 0, marked_count: 0, record_count: 0, ...plain },
  ]);
});

test("buổi lúc 00:30 và 23:00 vẫn thuộc hôm nay", async () => {
  const math = await addClass("Toán 9A");
  const early = await addSession(math, TODAY, "00:30");
  const late = await addSession(math, TODAY, "23:00");

  assert.deepEqual(ids((await overview()).sessions), [early.id, late.id]);
});

test("sĩ số chỉ tính em đang học vào ngày đó", async () => {
  const math = await addClass("Toán 9A");
  const session = await addSession(math, TODAY);
  const staying = await addStudent(math, "Em đang học");
  await addStudent(math, "Em nhập học đúng hôm nay", { joinedOn: TODAY });
  const lastDay = await addStudent(math, "Em rút đúng hôm nay");
  const gone = await addStudent(math, "Em đã rút");
  await addStudent(math, "Em chưa nhập học", { joinedOn: "2026-12-27" });
  await mark(session, staying);
  await mark(session, gone);
  await store.leaveEnrollment(lastDay.id, TODAY);
  await store.leaveEnrollment(gone.id, "2026-12-20");

  const [row] = (await overview()).sessions;
  assert.equal(row.student_count, 3);
  assert.equal(row.marked_count, 1);
});

test("buổi trước chưa điểm danh xong", async () => {
  const math = await addClass("Toán 9A");
  const empty = await addClass("Lớp trống");
  const first = await addStudent(math, "Nguyễn Văn An");
  const second = await addStudent(math, "Trần Thị Bình");
  const oldest = await addSession(math, "2026-12-19", "00:30");
  const tooOld = await addSession(math, "2026-12-18", "23:00");
  const complete = await addSession(math, "2026-12-24");
  const yesterday = await addSession(math, "2026-12-25", "23:00");
  await addSession(empty, "2026-12-23");
  await addSession(math, TODAY);
  await mark(oldest, first);
  await mark(tooOld, first);
  await mark(complete, first);
  await mark(complete, second, "ABSENT");

  const { unfinished } = await overview();
  assert.deepEqual(ids(unfinished), [yesterday.id, oldest.id]);
  assert.equal(unfinished[1].student_count, 2);
  assert.equal(unfinished[1].marked_count, 1);
});

test("hôm nay trống thì trả buổi kế tiếp", async () => {
  const math = await addClass("Toán 9A");
  await addSession(math, "2026-12-25");
  await addSession(math, "2027-01-02");
  const next = await addSession(math, "2026-12-27", "00:30");

  const free = await overview();
  assert.deepEqual(free.sessions, []);
  assert.equal(free.next_session.id, next.id);
  assert.equal(free.next_session.class_name, "Toán 9A");

  await addSession(math, TODAY);
  const busy = await overview();
  assert.equal(busy.sessions.length, 1);
  assert.equal(busy.next_session, null);
});

test("danh sách vắng gồm mọi ngày chưa báo", async () => {
  const math = await addClass("Toán 9A");
  const absent = await addStudent(math, "Nguyễn Văn An", { parent_name: "Nguyễn Văn Ba", contact_phone: "0901" });
  const excused = await addStudent(math, "Em nghỉ phép");
  const late = await addStudent(math, "Em đi muộn");
  const reported = await addStudent(math, "Em đã báo");
  const current = await addSession(math, TODAY);
  const older = await addSession(math, "2026-12-01", "19:00");
  const newRecord = await mark(current, absent, "ABSENT");
  const oldRecord = await mark(older, absent, "ABSENT");
  await mark(current, excused, "EXCUSED");
  await mark(current, late, "LATE");
  await store.setAbsenceNotified((await mark(current, reported, "ABSENT")).id, admin.id);

  const student = { full_name: "Nguyễn Văn An", parent_name: "Nguyễn Văn Ba", contact_phone: "0901", class_name: "Toán 9A" };
  assert.deepEqual((await overview()).absences, [
    { id: oldRecord.id, ...student, starts_at: "2026-12-01T19:00:00" },
    { id: newRecord.id, ...student, starts_at: "2026-12-26T17:30:00" },
  ]);
});

test("học phí đếm mỗi em một lần", async () => {
  const math = await addClass("Toán 9A");
  const literature = await addClass("Văn 9A");
  const missing = await addClass("Lý 9A");
  const oldOnly = await addClass("Hóa 9A");
  const locked = await addClass("Lớp khóa");
  const free = await addClass("Lớp miễn phí", 0);
  await addClass("Lớp trống");
  const departed = await addClass("Lớp đã rút hết");

  const owing = await addStudent(math, "Em còn nợ");
  const owingAgain = await store.createEnrollment({ classId: literature.id, studentId: owing.student_id, joinedOn: "2026-12-01" });
  const paid = await addStudent(math, "Em đã đóng");
  await invoice(owing);
  await invoice(owingAgain, { paid: 100000 });
  await invoice(paid, { paid: 500000 });
  await invoice(paid, { month: "2026-11" });
  await addStudent(missing, "Em lớp Lý");
  await invoice(await addStudent(oldOnly, "Em lớp Hóa"), { month: "2026-11" });
  await addStudent(locked, "Em lớp khóa");
  await store.updateClass(locked.id, { name: locked.name, monthlyFeeVnd: 500000, isActive: false });
  await addStudent(free, "Em lớp miễn phí");
  await store.leaveEnrollment((await addStudent(departed, "Em đã rút")).id, "2026-12-20");

  assert.deepEqual((await overview()).tuition, { month: "2026-12", students_owing: 1, classes_without_invoices: 2 });
});

test("giáo viên chỉ thấy lớp mình và không thấy tiền", async () => {
  const mine = await addClass("Toán 9A");
  const other = await addClass("Văn 9A");
  await store.assignTeachers(mine.id, [teacher.id]);
  await addStudent(mine, "Nguyễn Văn An");
  await addStudent(other, "Trần Thị Bình");
  const current = await addSession(mine, TODAY);
  await addSession(other, TODAY);
  const past = await addSession(mine, "2026-12-25");
  await addSession(other, "2026-12-25");

  const body = await overview(teacherCookie);
  assert.deepEqual(ids(body.sessions), [current.id]);
  assert.deepEqual(ids(body.unfinished), [past.id]);
  assert.equal("absences" in body, false);
  assert.equal("tuition" in body, false);

  // Buổi kế tiếp cũng chỉ lấy trong lớp được phân công.
  await db.query("DELETE FROM schedules WHERE id = $1", [current.id]);
  await addSession(other, "2026-12-27");
  const later = await addSession(mine, "2026-12-28");
  assert.equal((await overview(teacherCookie)).next_session.id, later.id);
});

test("giáo viên chưa có lớp", async () => {
  const math = await addClass("Toán 9A");
  await addStudent(math, "Nguyễn Văn An");
  await addSession(math, TODAY);
  await addSession(math, "2026-12-25");
  await addSession(math, "2026-12-27");

  assert.deepEqual(await overview(idleTeacherCookie), { date: TODAY, sessions: [], next_session: null, unfinished: [] });
});

test("cancelled sessions stay in today's list but never in unfinished or next session", async () => {
  const math = await addClass("Toán 9A");
  await addStudent(math, "Nguyễn Văn An");
  const current = await addSession(math, TODAY);
  const past = await addSession(math, "2026-12-24");
  const cancelledPast = await addSession(math, "2026-12-25");
  const cancelledNext = await addSession(math, "2026-12-27");
  const next = await addSession(math, "2026-12-28");
  for (const session of [current, cancelledPast, cancelledNext]) await store.cancel(session.id, admin.id);

  const body = await overview();
  assert.deepEqual(body.sessions.map((session) => [session.id, session.cancelled]), [[current.id, true]]);
  assert.deepEqual(ids(body.unfinished), [past.id]);
  assert.equal(body.next_session.id, next.id);
});

test("a day with only cancelled sessions still offers the next real session", async () => {
  const math = await addClass("Toán 9A");
  const first = await addSession(math, TODAY, "08:00");
  const second = await addSession(math, TODAY, "17:30");
  const next = await addSession(math, "2026-12-29");

  await store.cancel(first.id, admin.id);
  assert.equal((await overview()).next_session, null);
  await store.cancel(second.id, admin.id);
  const body = await overview();
  assert.deepEqual(ids(body.sessions), [first.id, second.id]);
  assert.equal(body.next_session.id, next.id);
});

test("admins see a cancellation until it is reported and settled; teachers never get the key", async () => {
  const math = await addClass("Toán 9A");
  await store.assignTeachers(math.id, [teacher.id]);
  const later = await addSession(math, "2027-02-01");
  const older = await addSession(math, "2026-11-02");
  await addSession(math, TODAY);
  const listed = async () => ids((await overview()).cancellations);
  assert.deepEqual(await listed(), []);

  await store.cancel(later.id, teacher.id);
  await store.cancel(older.id, teacher.id);
  const { cancellations } = await overview();
  assert.deepEqual(ids(cancellations), [older.id, later.id]);
  assert.deepEqual(cancellations[0], await store.getSession(older.id));
  assert.equal("cancellations" in await overview(teacherCookie), false);

  await store.setCancelNotified(older.id, admin.id);
  assert.deepEqual(await listed(), [older.id, later.id]);
  await makeUp(older, math, "2026-12-30");
  assert.deepEqual(await listed(), [later.id]);

  // Đã chọn không cần bù nhưng chưa báo phụ huynh thì vẫn còn việc.
  await store.setMakeupSkipped(later.id, true);
  assert.deepEqual(await listed(), [later.id]);
  await store.setCancelNotified(later.id, admin.id);
  assert.deepEqual(await listed(), []);
});

test("cancelling a makeup lists the makeup, not the original session again", async () => {
  const math = await addClass("Toán 9A");
  const original = await addSession(math, "2026-12-24");
  await store.cancel(original.id, admin.id);
  await store.setCancelNotified(original.id, admin.id);
  const makeup = await makeUp(original, math, "2026-12-28");
  await store.cancel(makeup.id, admin.id);

  assert.deepEqual(ids((await overview()).cancellations), [makeup.id]);
});

test("chưa đăng nhập", async () => {
  assert.equal((await fetch(`${baseUrl}/api/today`)).status, 401);
});
