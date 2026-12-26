import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

const TODAY = "2026-12-20";

let db;
let server;
let baseUrl;
let cookie;
let teacherCookie;
let store;
let classRow;
let otherClass;
let staying;
let leaving;
let otherEnrollment;
let firstSession;
let laterSession;

before(async () => {
  db = await createTestDatabase();
  const credentials = await hashPassword("password-test-admin-1");
  await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('admin', 'Quản lý', $1, $2, 'ADMIN')", [credentials.hash, credentials.salt]);
  store = createStore(db);
  const teacherCredentials = await hashPassword("password-test-teacher-1");
  const teacher = await store.createUser({ username: "teacher", displayName: "Giáo viên", passwordHash: teacherCredentials.hash, passwordSalt: teacherCredentials.salt, role: "TEACHER" });

  classRow = await store.createClass({ name: "Toán 9A", monthlyFeeVnd: 500000 });
  otherClass = await store.createClass({ name: "Văn 9A" });
  await store.assignTeachers(classRow.id, [teacher.id]);

  const stayingStudent = await store.createStudent({ full_name: "Nguyễn Văn An", contact_phone: "0901", address: "", notes: "" });
  const leavingStudent = await store.createStudent({ full_name: "Trần Thị Bình", contact_phone: "", address: "", notes: "" });
  const outsiderStudent = await store.createStudent({ full_name: "Lê Văn Cường", contact_phone: "", address: "", notes: "" });

  staying = await store.createEnrollment({ classId: classRow.id, studentId: stayingStudent.id, joinedOn: "2026-12-01" });
  leaving = await store.createEnrollment({ classId: classRow.id, studentId: leavingStudent.id, joinedOn: "2026-12-01" });
  otherEnrollment = await store.createEnrollment({ classId: otherClass.id, studentId: outsiderStudent.id, joinedOn: "2026-12-01" });
  await store.leaveEnrollment(leaving.id, "2026-12-10");

  firstSession = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-05T19:00:00", ends_at: "2026-12-05T20:30:00", location: "", notes: "" }, 1);
  laterSession = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-15T19:00:00", ends_at: "2026-12-15T20:30:00", location: "", notes: "" }, 1);

  server = createApp(db, { today: () => TODAY }).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  cookie = await signIn("admin", "password-test-admin-1");
  teacherCookie = await signIn("teacher", "password-test-teacher-1");
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function signIn(username, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
  assert.equal(response.status, 200);
  return response.headers.get("set-cookie").split(";")[0];
}

function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, { ...options, headers: { "content-type": "application/json", cookie, ...options.headers } });
}

test("roster chỉ gồm học sinh có hiệu lực vào ngày buổi học", async () => {
  const early = await (await request(`/api/attendance/session/${firstSession.id}`)).json();
  assert.deepEqual(early.roster.map((row) => row.full_name), ["Nguyễn Văn An", "Trần Thị Bình"]);
  assert.equal(early.roster[0].status, null);

  const late = await (await request(`/api/attendance/session/${laterSession.id}`)).json();
  assert.deepEqual(late.roster.map((row) => row.full_name), ["Nguyễn Văn An"]);
});

test("lưu cả buổi trong một lần và không tạo bản ghi trùng", async () => {
  const roster = await (await request(`/api/attendance/session/${firstSession.id}`)).json();
  const payload = { records: roster.roster.map((row) => ({ enrollment_id: row.enrollment_id, status: "PRESENT", note: "" })) };

  const saved = await request(`/api/attendance/session/${firstSession.id}`, { method: "PUT", body: JSON.stringify(payload) });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).records.length, 2);

  payload.records[0].status = "ABSENT";
  const again = await request(`/api/attendance/session/${firstSession.id}`, { method: "PUT", body: JSON.stringify(payload) });
  assert.equal(again.status, 200);
  const rows = (await again.json()).records;
  assert.equal(rows.length, 2);
  assert.ok(rows.some((row) => row.status === "ABSENT"));

  const refreshed = await (await request(`/api/attendance/session/${firstSession.id}`)).json();
  assert.ok(refreshed.roster.every((row) => row.status));
});

test("một bản ghi sai làm hỏng cả lượt lưu", async () => {
  const before = (await db.query("SELECT COUNT(*) AS count FROM attendance_records WHERE schedule_id = $1", [laterSession.id])).rows[0].count;
  const response = await request(`/api/attendance/session/${laterSession.id}`, {
    method: "PUT",
    body: JSON.stringify({ records: [
      { enrollment_id: staying.id, status: "PRESENT" },
      { enrollment_id: otherEnrollment.id, status: "PRESENT" },
    ] }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /không thuộc lớp/);
  assert.equal((await db.query("SELECT COUNT(*) AS count FROM attendance_records WHERE schedule_id = $1", [laterSession.id])).rows[0].count, before);
});

test("chưa đến ngày học thì không điểm danh được, đúng ngày thì được từ đầu ngày", async () => {
  const add = (date) => store.createSchedule({ class_id: classRow.id, starts_at: `${date}T19:00:00`, ends_at: `${date}T20:30:00`, location: "", notes: "" }, 1);
  const tomorrow = await add("2026-12-21");
  const today = await add(TODAY);
  const record = { enrollment_id: staying.id, status: "PRESENT", note: "" };
  const send = (method, path, body, as = cookie) => request(path, { method, body: JSON.stringify(body), headers: { cookie: as } });
  const upcoming = async (session) => (await (await request(`/api/attendance/session/${session.id}`)).json()).schedule.upcoming;
  assert.equal(await upcoming(tomorrow), true);
  assert.equal(await upcoming(today), false);

  const saved = await send("POST", "/api/attendance", { ...record, schedule_id: today.id });
  assert.equal(saved.status, 201);
  const { id } = await saved.json();
  const error = "Chưa đến ngày học, từ ngày 21/12/2026 mới điểm danh được.";
  for (const response of [
    await send("PUT", `/api/attendance/session/${tomorrow.id}`, { records: [record] }),
    await send("PUT", `/api/attendance/session/${tomorrow.id}`, { records: [record] }, teacherCookie),
    await send("POST", "/api/attendance", { ...record, schedule_id: tomorrow.id }),
    await send("PATCH", `/api/attendance/${id}`, { ...record, schedule_id: tomorrow.id }),
  ]) {
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error });
  }
  const rows = await db.query("SELECT schedule_id FROM attendance_records WHERE schedule_id = ANY($1)", [[tomorrow.id, today.id]]);
  assert.deepEqual(rows.rows, [{ schedule_id: today.id }]);
});

test("từ chối trạng thái lạ và buổi học không tồn tại", async () => {
  const invalid = await request(`/api/attendance/session/${firstSession.id}`, { method: "PUT", body: JSON.stringify({ records: [{ enrollment_id: staying.id, status: "NGHỈ" }] }) });
  assert.equal(invalid.status, 400);

  assert.equal((await request("/api/attendance/session/9999")).status, 404);
  assert.equal((await request("/api/attendance/session/9999", { method: "PUT", body: JSON.stringify({ records: [] }) })).status, 404);
});

test("giáo viên điểm danh được lớp mình phụ trách", async () => {
  const rosterResponse = await fetch(`${baseUrl}/api/attendance/session/${firstSession.id}`, { headers: { cookie: teacherCookie } });
  assert.equal(rosterResponse.status, 200);
  const roster = await rosterResponse.json();

  const target = roster.roster[0];
  const saved = await fetch(`${baseUrl}/api/attendance/session/${firstSession.id}`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: teacherCookie },
    body: JSON.stringify({ records: [{ enrollment_id: target.enrollment_id, status: "LATE", note: "GV điểm danh" }] }),
  });
  assert.equal(saved.status, 200);
  const rows = (await saved.json()).records;
  const row = rows.find((item) => item.enrollment_id === target.enrollment_id);
  assert.equal(row.status, "LATE");
  assert.equal(row.note, "GV điểm danh");
});

test("giáo viên không điểm danh được lớp không phụ trách", async () => {
  const foreign = await store.createSchedule({ class_id: otherClass.id, starts_at: "2026-12-05T19:00:00", ends_at: "2026-12-05T20:30:00", location: "", notes: "" }, 1);
  const read = await fetch(`${baseUrl}/api/attendance/session/${foreign.id}`, { headers: { cookie: teacherCookie } });
  assert.equal(read.status, 403);
  const write = await fetch(`${baseUrl}/api/attendance/session/${foreign.id}`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: teacherCookie },
    body: JSON.stringify({ records: [] }),
  });
  assert.equal(write.status, 403);
});
