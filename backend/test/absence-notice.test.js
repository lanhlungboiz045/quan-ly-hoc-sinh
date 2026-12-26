import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

let db;
let server;
let baseUrl;
let store;
let classRow;
let enrollment;
let otherEnrollment;
let session;
let otherSession;
let admin;
let adminCookie;
let secondAdminCookie;
let teacherCookie;

before(async () => {
  db = await createTestDatabase();
  store = createStore(db);
  admin = await createAccount("admin", "password-test-admin-1", "ADMIN");
  await createAccount("admin2", "password-test-admin-2", "ADMIN");
  const teacher = await createAccount("teacher", "password-test-teacher-1", "TEACHER");

  classRow = await store.createClass({ name: "Toán 9A", monthlyFeeVnd: 500000 });
  await store.assignTeachers(classRow.id, [teacher.id]);
  const student = await store.createStudent({ full_name: "Nguyễn Văn An", contact_phone: "0901", address: "", notes: "" });
  const otherStudent = await store.createStudent({ full_name: "Trần Thị Bình", contact_phone: "", address: "", notes: "" });
  enrollment = await store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-12-01" });
  otherEnrollment = await store.createEnrollment({ classId: classRow.id, studentId: otherStudent.id, joinedOn: "2026-12-01" });
  session = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-05T19:00:00", ends_at: "2026-12-05T20:30:00", location: "", notes: "" }, 1);
  otherSession = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-12T19:00:00", ends_at: "2026-12-12T20:30:00", location: "", notes: "" }, 1);

  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  adminCookie = await signIn("admin", "password-test-admin-1");
  secondAdminCookie = await signIn("admin2", "password-test-admin-2");
  teacherCookie = await signIn("teacher", "password-test-teacher-1");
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

function request(path, { cookie = adminCookie, method, body } = {}) {
  return fetch(`${baseUrl}${path}`, { method, body: body && JSON.stringify(body), headers: { "content-type": "application/json", cookie } });
}

async function record(id) {
  return (await db.query("SELECT status, notified_at, notified_by FROM attendance_records WHERE id = $1", [id])).rows[0];
}

// Đưa em về đúng trạng thái này và chưa báo phụ huynh, để mỗi test không phụ thuộc test trước.
async function freshRecord(status) {
  const row = await store.saveAttendance({ scheduleId: session.id, enrollmentId: enrollment.id, status });
  await db.query("UPDATE attendance_records SET notified_at = NULL, notified_by = NULL WHERE id = $1", [row.id]);
  return row.id;
}

const notify = (id, options) => request(`/api/attendance/${id}/notified`, { method: "POST", ...options });
const undo = (id, options) => request(`/api/attendance/${id}/notified`, { method: "DELETE", ...options });

test("quản lý đánh dấu đã báo rồi hoàn tác", async () => {
  const id = await freshRecord("ABSENT");

  const marked = await notify(id);
  assert.equal(marked.status, 200);
  const body = await marked.json();
  assert.deepEqual(Object.keys(body), ["id", "notified_at"]);
  assert.equal(body.id, id);
  assert.ok(body.notified_at);
  assert.equal((await record(id)).notified_by, admin.id);

  const undone = await undo(id);
  assert.equal(undone.status, 200);
  assert.deepEqual(await undone.json(), { id, notified_at: null });
  assert.deepEqual(await record(id), { status: "ABSENT", notified_at: null, notified_by: null });
});

test("bấm hai lần giữ lần báo đầu tiên", async () => {
  const id = await freshRecord("ABSENT");

  const first = await notify(id);
  assert.equal(first.status, 200);
  const stored = await record(id);
  assert.ok(stored.notified_at);
  const second = await notify(id, { cookie: secondAdminCookie });
  assert.equal(second.status, 200);

  assert.deepEqual(await second.json(), await first.json());
  assert.deepEqual(await record(id), stored);
  assert.equal(stored.notified_by, admin.id);
});

test("giáo viên không được đánh dấu", async () => {
  const id = await freshRecord("ABSENT");
  assert.equal((await notify(id, { cookie: teacherCookie })).status, 403);
  assert.equal((await record(id)).notified_at, null);

  await notify(id);
  assert.equal((await undo(id, { cookie: teacherCookie })).status, 403);
  assert.ok((await record(id)).notified_at);
});

test("chỉ đánh dấu được em vắng", async () => {
  const id = await freshRecord("EXCUSED");
  for (const call of [notify, undo]) {
    const rejected = await call(id);
    assert.equal(rejected.status, 409);
    assert.equal((await rejected.json()).error, "Chỉ báo phụ huynh khi học sinh vắng.");
    assert.equal((await call(9999)).status, 404);
  }
  assert.equal((await record(id)).notified_at, null);
});

test("lưu lại vẫn vắng thì giữ, đổi trạng thái thì phải báo lại", async () => {
  const id = await freshRecord("ABSENT");
  await notify(id);
  const stored = await record(id);
  assert.ok(stored.notified_at);

  const saveSession = async (status) => {
    const response = await request(`/api/attendance/session/${session.id}`, { method: "PUT", body: { records: [{ enrollment_id: enrollment.id, status, note: "" }] } });
    assert.equal(response.status, 200);
  };
  await saveSession("ABSENT");
  assert.deepEqual(await record(id), stored);
  await saveSession("PRESENT");
  assert.deepEqual(await record(id), { status: "PRESENT", notified_at: null, notified_by: null });
  await saveSession("ABSENT");
  assert.deepEqual(await record(id), { status: "ABSENT", notified_at: null, notified_by: null });
});

test("lưu từng bản ghi cũng giữ hoặc xóa trạng thái đã báo", async () => {
  const id = await freshRecord("ABSENT");
  await notify(id);
  const stored = await record(id);
  assert.ok(stored.notified_at);
  const payload = { schedule_id: session.id, enrollment_id: enrollment.id, status: "ABSENT", note: "Đã gọi" };

  assert.equal((await request("/api/attendance", { method: "POST", body: payload })).status, 201);
  assert.deepEqual(await record(id), stored);
  assert.equal((await request(`/api/attendance/${id}`, { method: "PATCH", body: payload })).status, 200);
  assert.deepEqual(await record(id), stored);

  await request("/api/attendance", { method: "POST", body: { ...payload, status: "LATE" } });
  assert.equal((await record(id)).notified_at, null);

  // Đổi trạng thái, buổi học hoặc học sinh qua PATCH đều phải báo lại.
  for (const change of [{ status: "PRESENT" }, { schedule_id: otherSession.id }, { enrollment_id: otherEnrollment.id }]) {
    await request(`/api/attendance/${id}`, { method: "PATCH", body: payload });
    await notify(id);
    assert.ok((await record(id)).notified_at);
    assert.equal((await request(`/api/attendance/${id}`, { method: "PATCH", body: { ...payload, ...change } })).status, 200);
    const { notified_at, notified_by } = await record(id);
    assert.deepEqual({ notified_at, notified_by }, { notified_at: null, notified_by: null }, JSON.stringify(change));
  }
});
