import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import express from "express";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createSchedulesRouter } from "../modules/schedules.routes.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

const TODAY = "2026-12-26";
const NOT_FOUND = "Không tìm thấy buổi học.";
const HAS_ATTENDANCE = "Buổi học đã có điểm danh nên không báo nghỉ được. Quản lý cần xóa điểm danh của buổi này trước.";
const HAS_MAKEUP = "Buổi nghỉ đã xếp buổi bù. Hãy xóa buổi bù trước.";
const NOT_CANCELLED = "Buổi học này không báo nghỉ.";
const NO_ATTENDANCE = "Buổi học đã báo nghỉ nên không điểm danh được.";
const COUNT_CHANGED = "Điểm danh của buổi này vừa thay đổi. Hãy tải lại rồi thử lại.";

let db;
let server;
let baseUrl;
let store;
let admin;
let teacher;
const cookies = {};

before(async () => {
  db = await createTestDatabase();
  store = createStore(db);
  admin = await createAccount("admin", "Quản lý", "ADMIN");
  teacher = await createAccount("teacher", "Cô Hà", "TEACHER");
  await createAccount("other", "Thầy Nam", "TEACHER");

  server = createApp(db, { today: () => TODAY }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  for (const username of ["admin", "teacher", "other"]) cookies[username] = await signIn(username);
});

beforeEach(async () => {
  await db.query("TRUNCATE students, classes, class_teachers, enrollments, schedules, attendance_records, payments RESTART IDENTITY CASCADE");
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function createAccount(username, displayName, role) {
  const { hash, salt } = await hashPassword("password-test-1");
  return store.createUser({ username, displayName, passwordHash: hash, passwordSalt: salt, role });
}

async function signIn(username) {
  const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password: "password-test-1" }) });
  assert.equal(response.status, 200);
  return response.headers.get("set-cookie").split(";")[0];
}

// Trả { status, body }; body là undefined khi máy chủ không gửi nội dung.
async function call(method, path, body, as = "admin") {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method, headers: { cookie: cookies[as], ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined };
}

async function ok(method, path, body, as) {
  const response = await call(method, path, body, as);
  assert.ok(response.status < 300, `${method} ${path}: ${response.status} ${response.body?.error}`);
  return response.body;
}

async function refused(status, error, method, path, body, as) {
  assert.deepEqual(await call(method, path, body, as), { status, body: { error } }, `${method} ${path}`);
}

async function addClass(name = "Toán 9A", { assigned = true } = {}) {
  const classRow = await store.createClass({ name });
  if (assigned) await store.assignTeachers(classRow.id, [teacher.id]);
  return classRow;
}

async function addStudent(classRow, name = "Nguyễn Văn An") {
  const student = await store.createStudent({ full_name: name });
  return store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-12-01" });
}

const slot = (classRow, date, extra = {}) => ({
  class_id: classRow.id, starts_at: `${date}T17:30:00`, ends_at: `${date}T19:00:00`, location: "", notes: "", ...extra,
});
const addSession = (classRow, date = "2026-12-24") => store.createSchedule(slot(classRow, date), admin.id);
const cancel = (session, as) => ok("POST", `/schedules/${session.id}/cancel`, undefined, as);
const addMakeup = (session, classRow, date = "2026-12-28") => ok("POST", "/schedules", slot(classRow, date, { makeup_for: session.id }));
const recordCount = async () => (await db.query("SELECT COUNT(*) AS count FROM attendance_records")).rows[0].count;
const records = (enrollment, status = "PRESENT") => ({ records: [{ enrollment_id: enrollment.id, status, note: "" }] });

test("a session carries its cancellation state and makeup links", async () => {
  const math = await addClass();
  const session = await store.createSchedule(slot(math, "2026-12-24", { location: "Phòng 1", notes: "Ôn tập" }), admin.id);
  const plain = {
    id: session.id, class_id: math.id, class_name: "Toán 9A", starts_at: "2026-12-24T17:30:00", ends_at: "2026-12-24T19:00:00",
    location: "Phòng 1", student_count: 0, marked_count: 0, notes: "Ôn tập", record_count: 0,
    cancelled: false, cancelled_by_name: null, cancel_notified: false, makeup_skipped: false, makeup: null, makeup_for: null,
  };
  assert.deepEqual(await store.getSession(session.id), plain);
  assert.equal(await store.getSession(999), undefined);

  await cancel(session);
  const makeup = await addMakeup(session, math);
  assert.equal(makeup.makeup_for, session.id);
  assert.deepEqual(await store.getSession(session.id), {
    ...plain, cancelled: true, cancelled_by_name: "Quản lý", makeup: { id: makeup.id, starts_at: "2026-12-28T17:30:00", cancelled: false },
  });
  assert.deepEqual((await store.getSession(makeup.id)).makeup_for, { id: session.id, starts_at: "2026-12-24T17:30:00" });

  // Buổi bù cũng nghỉ, rồi được hoàn tác.
  await cancel(makeup);
  assert.equal((await store.getSession(session.id)).makeup.cancelled, true);
  await ok("DELETE", `/schedules/${makeup.id}/cancel`);
  assert.equal((await store.getSession(session.id)).makeup.cancelled, false);
});

test("a makeup keeps its location and notes", async () => {
  const math = await addClass();
  const session = await addSession(math);
  await cancel(session);
  const makeup = await ok("POST", "/schedules", slot(math, "2026-12-28", { makeup_for: session.id, location: "Phòng 2", notes: "Học bù" }));
  const { location, notes } = await store.getSession(makeup.id);
  assert.deepEqual({ location, notes }, { location: "Phòng 2", notes: "Học bù" });
});

test("the attendance sheet says whether the session is cancelled", async () => {
  const session = await addSession(await addClass());
  const sheet = async () => (await ok("GET", `/attendance/session/${session.id}`, undefined, "teacher")).schedule.cancelled;
  assert.equal(await sheet(), false);
  await cancel(session);
  assert.equal(await sheet(), true);
});

test("a session deleted right after an action is reported as not found", async () => {
  const session = await addSession(await addClass());
  const app = express();
  app.use((req, _res, next) => { req.user = admin; next(); });
  // Người khác xóa buổi học ngay sau khi lệnh báo nghỉ ghi xong.
  app.use(createSchedulesRouter(db, { ...store, async cancel(...args) { await store.cancel(...args); await store.deleteSchedule(session.id); } }));
  const racing = app.listen(0);
  try {
    await new Promise((resolve) => racing.once("listening", resolve));
    const response = await fetch(`http://127.0.0.1:${racing.address().port}/${session.id}/cancel`, { method: "POST" });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: NOT_FOUND });
  } finally {
    await new Promise((resolve) => racing.close(resolve));
  }
});

test("a teacher cancels a session and the first canceller is kept", async () => {
  const session = await addSession(await addClass());
  const first = await cancel(session, "teacher");
  assert.equal(first.cancelled, true);
  assert.equal(first.cancelled_by_name, "Cô Hà");
  assert.equal(first.makeup_skipped, false);

  const again = await ok("POST", `/schedules/${session.id}/cancel`, { makeup_skipped: true });
  assert.deepEqual(again, first);
});

test("cancelling can choose no makeup at once, and only accepts a boolean", async () => {
  const session = await addSession(await addClass());
  assert.equal((await call("POST", `/schedules/${session.id}/cancel`, { makeup_skipped: "yes" })).status, 400);
  assert.equal((await store.getSession(session.id)).cancelled, false);
  assert.equal((await ok("POST", `/schedules/${session.id}/cancel`, { makeup_skipped: true })).makeup_skipped, true);
  assert.equal((await call("PUT", `/schedules/${session.id}/makeup-skipped`, {})).status, 400);
  assert.equal((await ok("PUT", `/schedules/${session.id}/makeup-skipped`, { skipped: false })).makeup_skipped, false);
});

test("a session with attendance cannot be cancelled until an admin clears it", async () => {
  const math = await addClass();
  const session = await addSession(math);
  await ok("PUT", `/attendance/session/${session.id}`, { records: [
    { enrollment_id: (await addStudent(math)).id, status: "PRESENT" },
    { enrollment_id: (await addStudent(math, "Trần Thị Bình")).id, status: "ABSENT" },
  ] }, "teacher");
  const path = `/attendance/session/${session.id}`;

  await refused(409, HAS_ATTENDANCE, "POST", `/schedules/${session.id}/cancel`, undefined, "teacher");
  assert.equal((await call("DELETE", `${path}?count=2`, undefined, "teacher")).status, 403);
  for (const query of ["", "?count=", "?count=-2", "?count=2.0", "?count=2&count=2"]) {
    await refused(400, "Thiếu số lượt điểm danh đang thấy.", "DELETE", path + query);
  }
  await refused(409, COUNT_CHANGED, "DELETE", `${path}?count=1`);
  assert.equal(await recordCount(), 2);

  assert.deepEqual(await call("DELETE", `${path}?count=2`), { status: 204, body: undefined });
  assert.equal(await recordCount(), 0);
  assert.equal((await cancel(session, "teacher")).cancelled, true);
});

test("records of a student who has since left still block cancelling and can be cleared", async () => {
  const math = await addClass();
  const enrollment = await addStudent(math);
  const session = await addSession(math);
  await store.saveAttendance({ scheduleId: session.id, enrollmentId: enrollment.id, status: "PRESENT" });
  await store.leaveEnrollment(enrollment.id, "2026-12-20");

  const { marked_count, record_count } = await store.getSession(session.id);
  assert.deepEqual({ marked_count, record_count }, { marked_count: 0, record_count: 1 });
  await refused(409, HAS_ATTENDANCE, "POST", `/schedules/${session.id}/cancel`);
  assert.equal((await call("DELETE", `/attendance/session/${session.id}?count=1`)).status, 204);
  assert.equal((await cancel(session)).cancelled, true);
});

test("a cancelled session refuses attendance through all three write paths", async () => {
  const math = await addClass();
  const enrollment = await addStudent(math);
  const session = await addSession(math);
  const taught = await addSession(math, "2026-12-22");
  const record = await store.saveAttendance({ scheduleId: taught.id, enrollmentId: enrollment.id, status: "PRESENT" });
  await cancel(session);

  const row = { schedule_id: session.id, enrollment_id: enrollment.id, status: "PRESENT", note: "" };
  await refused(409, NO_ATTENDANCE, "PUT", `/attendance/session/${session.id}`, records(enrollment), "teacher");
  await refused(409, NO_ATTENDANCE, "POST", "/attendance", row);
  await refused(409, NO_ATTENDANCE, "PATCH", `/attendance/${record.id}`, row);
  const { rows } = await db.query("SELECT schedule_id FROM attendance_records");
  assert.deepEqual(rows, [{ schedule_id: taught.id }]);
});

test("cancelling and marking at the same time never leaves a cancelled session with records", async () => {
  const math = await addClass();
  const enrollment = await addStudent(math);
  for (const date of ["2026-12-21", "2026-12-22", "2026-12-23"]) {
    const session = await addSession(math, date);
    const [cancelled, marked] = await Promise.all([
      call("POST", `/schedules/${session.id}/cancel`),
      call("PUT", `/attendance/session/${session.id}`, records(enrollment), "teacher"),
    ]);
    assert.deepEqual([cancelled.status, marked.status].sort(), [200, 409]);
    const saved = await store.getSession(session.id);
    assert.equal(saved.cancelled, cancelled.status === 200);
    assert.equal(saved.record_count, marked.status === 200 ? 1 : 0);
  }
});

test("one makeup per cancelled session, in the same class", async () => {
  const math = await addClass();
  const literature = await addClass("Văn 9A");
  const session = await addSession(math);
  const makeup = (classRow, date = "2026-12-28", id = session.id) => ["POST", "/schedules", slot(classRow, date, { makeup_for: id }), "teacher"];

  await refused(409, NOT_CANCELLED, ...makeup(math));
  await cancel(session);
  await refused(400, "Buổi nghỉ cần bù không hợp lệ.", ...makeup(literature));
  await refused(400, "Buổi nghỉ cần bù không hợp lệ.", ...makeup(math, "2026-12-28", 999));
  await refused(400, "Buổi nghỉ cần bù không hợp lệ.", ...makeup(math, "2026-12-28", "abc"));

  const responses = await Promise.all([call(...makeup(math, "2026-12-28")), call(...makeup(math, "2026-12-20"))]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  assert.equal(responses.find((response) => response.status === 409).body.error, "Buổi nghỉ này đã có buổi bù.");
  const { rows } = await db.query("SELECT id FROM schedules WHERE makeup_for = $1", [session.id]);
  assert.equal(rows.length, 1);
});

test("undo, delete and skip are refused while a makeup exists, and allowed after it is deleted", async () => {
  const math = await addClass();
  const session = await addSession(math);
  await cancel(session);
  const makeup = await addMakeup(session, math);
  const path = `/schedules/${session.id}`;

  await refused(409, HAS_MAKEUP, "DELETE", `${path}/cancel`);
  await refused(409, HAS_MAKEUP, "DELETE", path);
  await refused(409, HAS_MAKEUP, "PUT", `${path}/makeup-skipped`, { skipped: true });

  assert.equal((await call("DELETE", `/schedules/${makeup.id}`)).status, 204);
  assert.equal((await store.getSession(session.id)).makeup, null);
  assert.equal((await ok("PUT", `${path}/makeup-skipped`, { skipped: true }, "teacher")).makeup_skipped, true);
  assert.equal((await ok("DELETE", `${path}/cancel`, undefined, "teacher")).cancelled, false);
  await cancel(session);
  assert.equal((await call("DELETE", path)).status, 204);
});

test("undo clears the notice so a second cancellation must be reported again", async () => {
  const session = await addSession(await addClass());
  const path = `/schedules/${session.id}`;
  await ok("POST", `${path}/cancel`, { makeup_skipped: true }, "teacher");
  assert.equal((await ok("POST", `${path}/cancel-notified`)).cancel_notified, true);

  const { cancelled, cancelled_by_name, cancel_notified, makeup_skipped } = await ok("DELETE", `${path}/cancel`);
  assert.deepEqual({ cancelled, cancelled_by_name, cancel_notified, makeup_skipped },
    { cancelled: false, cancelled_by_name: null, cancel_notified: false, makeup_skipped: false });
  const again = await cancel(session);
  assert.equal(again.cancelled_by_name, "Quản lý");
  assert.equal(again.cancel_notified, false);
});

test("scheduling a makeup clears the no-makeup choice, and a makeup can be cancelled itself", async () => {
  const math = await addClass();
  const session = await addSession(math);
  await ok("POST", `/schedules/${session.id}/cancel`, { makeup_skipped: true });
  const makeup = await addMakeup(session, math);
  assert.equal((await store.getSession(session.id)).makeup_skipped, false);

  const cancelled = await cancel(makeup, "teacher");
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.makeup_for.id, session.id);
  const second = await addMakeup(makeup, math, "2026-12-30");
  assert.equal((await store.getSession(makeup.id)).makeup.id, second.id);
});

test("a cancelled session cannot be edited and a makeup cannot change class", async () => {
  const math = await addClass();
  const literature = await addClass("Văn 9A");
  const session = await addSession(math);
  await cancel(session);
  await refused(409, "Buổi học đã báo nghỉ. Hãy hoàn tác báo nghỉ trước khi sửa.", "PATCH", `/schedules/${session.id}`, slot(math, "2026-12-25"));
  const makeup = await addMakeup(session, math);
  await refused(409, "Buổi bù phải cùng lớp với buổi nghỉ.", "PATCH", `/schedules/${makeup.id}`, slot(literature, "2026-12-28"));
  const moved = await ok("PATCH", `/schedules/${makeup.id}`, slot(math, "2026-12-29"), "teacher");
  assert.equal(moved.starts_at, "2026-12-29T17:30:00");
  assert.equal(moved.makeup_for, session.id);
});

test("only admins mark a cancellation as reported; other teachers get 403 everywhere", async () => {
  const session = await addSession(await addClass());
  const path = `/schedules/${session.id}`;
  await cancel(session);
  for (const method of ["POST", "DELETE"]) {
    assert.equal((await call(method, `${path}/cancel-notified`, undefined, "teacher")).status, 403);
  }
  for (const [method, suffix, body] of [["POST", "/cancel"], ["DELETE", "/cancel"], ["PUT", "/makeup-skipped", { skipped: true }], ["POST", "/cancel-notified"], ["DELETE", "/cancel-notified"]]) {
    assert.equal((await call(method, path + suffix, body, "other")).status, 403, method + suffix);
  }
  assert.equal((await call("POST", "/schedules", slot({ id: session.class_id }, "2026-12-28", { makeup_for: session.id }), "other")).status, 403);

  assert.equal((await ok("POST", `${path}/cancel-notified`)).cancel_notified, true);
  const notice = async () => (await db.query("SELECT cancel_notified_at, cancel_notified_by FROM schedules WHERE id = $1", [session.id])).rows[0];
  const first = await notice();
  assert.equal(first.cancel_notified_by, admin.id);
  await store.setCancelNotified(session.id, teacher.id);
  assert.deepEqual(await notice(), first);
  assert.equal((await ok("DELETE", `${path}/cancel-notified`)).cancel_notified, false);
  assert.deepEqual(await notice(), { cancel_notified_at: null, cancel_notified_by: null });
});

test("sessions that are not cancelled or do not exist are refused", async () => {
  const session = await addSession(await addClass());
  const actions = [["DELETE", "/cancel"], ["PUT", "/makeup-skipped", { skipped: true }], ["POST", "/cancel-notified"], ["DELETE", "/cancel-notified"]];
  for (const [method, suffix, body] of actions) {
    await refused(409, NOT_CANCELLED, method, `/schedules/${session.id}${suffix}`, body);
  }
  for (const [method, suffix, body] of [["POST", "/cancel"], ...actions]) {
    await refused(404, NOT_FOUND, method, `/schedules/999${suffix}`, body);
  }
  await refused(404, NOT_FOUND, "DELETE", "/attendance/session/999?count=0");
  await refused(404, NOT_FOUND, "POST", "/attendance", { schedule_id: 999, enrollment_id: 1, status: "PRESENT", note: "" });
});

test("bulk creation skips the slot of a cancelled session", async () => {
  const math = await addClass();
  await cancel(await addSession(math));
  const { starts_at, ends_at } = slot(math, "2026-12-24");
  assert.deepEqual(await ok("POST", "/schedules/bulk", { class_id: math.id, sessions: [{ starts_at, ends_at }], location: "", notes: "" }, "teacher"),
    { created: 0, skipped: 1 });
});

// Khi test, các transaction luôn chạy lần lượt (xem pg-test-helper.js) nên thiếu khóa cũng không lộ ra; kiểm tra thẳng lệnh khóa.
test("every write locks the session row before checking it", async () => {
  const math = await addClass();
  const enrollment = await addStudent(math);
  const statements = [];
  const spied = createStore({
    query: (...args) => db.query(...args),
    async connect() {
      const client = await db.connect();
      return { query: (sql, values) => { statements.push([sql, values]); return client.query(sql, values); }, release: () => client.release() };
    },
  });
  const session = await addSession(math);
  const attendance = { scheduleId: session.id, enrollmentId: enrollment.id, status: "PRESENT" };
  const recordId = async () => (await db.query("SELECT id FROM attendance_records")).rows[0].id;
  const writes = {
    saveAttendance: () => spied.saveAttendance(attendance),
    updateAttendance: async () => spied.updateAttendance(await recordId(), attendance),
    saveAttendanceSession: () => spied.saveAttendanceSession(session.id, [attendance]),
    clearAttendance: () => spied.clearAttendance(session.id, "1"),
    updateSchedule: () => spied.updateSchedule(session.id, slot(math, "2026-12-25")),
    cancel: () => spied.cancel(session.id, admin.id),
    setCancelNotified: () => spied.setCancelNotified(session.id, admin.id),
    setMakeupSkipped: () => spied.setMakeupSkipped(session.id, true),
    restore: () => spied.restore(session.id),
    cancelAgain: () => spied.cancel(session.id, admin.id),
    createMakeup: async () => db.query("DELETE FROM schedules WHERE id = $1", [(await spied.createMakeup(session.id, slot(math, "2026-12-28"), admin.id)).id]),
    deleteSchedule: () => spied.deleteSchedule(session.id),
  };
  for (const [name, write] of Object.entries(writes)) {
    statements.length = 0;
    await write();
    assert.equal(statements[0]?.[0], "BEGIN", name);
    assert.match(statements[1][0], /^SELECT .+ FROM schedules WHERE id = \$1 FOR UPDATE$/s, name);
    assert.deepEqual(statements[1][1], [session.id], name);
  }
});

test("class change and delete check attendance again under the lock", async () => {
  const math = await addClass();
  const literature = await addClass("Văn 9A");
  const session = await addSession(math);
  await store.saveAttendance({ scheduleId: session.id, enrollmentId: (await addStudent(math)).id, status: "PRESENT" });
  await assert.rejects(store.updateSchedule(session.id, slot(literature, "2026-12-24")), { status: 409, message: /trước khi chuyển sang lớp khác/ });
  await assert.rejects(store.deleteSchedule(session.id), { status: 409, message: /trước khi xoá buổi học/ });
});
