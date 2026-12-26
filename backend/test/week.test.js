import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

const TODAY = "2026-12-26";
const FROM = "2026-12-28";

let db;
let server;
let baseUrl;
let store;
let admin;
let teacher;
let otherTeacher;
const cookies = {};

before(async () => {
  db = await createTestDatabase();
  store = createStore(db);
  admin = await createAccount("admin", "Quản lý", "ADMIN");
  teacher = await createAccount("teacher", "Cô Hà", "TEACHER");
  otherTeacher = await createAccount("other", "Thầy Nam", "TEACHER");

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

async function getWeek(query, as = "admin") {
  const response = await fetch(`${baseUrl}/api/schedules/week${query}`, { headers: { cookie: cookies[as] } });
  return { status: response.status, body: await response.json() };
}

async function weekIds(query, as) {
  const { status, body } = await getWeek(`?from=${FROM}${query}`, as);
  assert.equal(status, 200, query);
  return body.sessions.map((session) => session.id);
}

async function addClass(name, teachers = []) {
  const classRow = await store.createClass({ name });
  await store.assignTeachers(classRow.id, teachers.map((user) => user.id));
  return classRow;
}

const slot = (classRow, date, time = "17:30", extra = {}) => ({
  class_id: classRow.id, starts_at: `${date}T${time}:00`, ends_at: `${date}T23:59:00`, location: "", notes: "", ...extra,
});
const addSession = (...args) => store.createSchedule(slot(...args), admin.id);

test("a week spanning new year returns exactly its seven days in order", async () => {
  const math = await addClass("Toán 9A");
  const last = await addSession(math, "2027-01-03", "23:00");
  const middle = await addSession(math, "2026-12-31");
  const first = await addSession(math, FROM, "00:30");
  await addSession(math, "2026-12-27", "23:00");
  await addSession(math, "2027-01-04", "00:30");

  const { status, body } = await getWeek(`?from=${FROM}`);
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body), ["from", "date", "sessions"]);
  assert.equal(body.from, FROM);
  assert.equal(body.date, TODAY);
  assert.deepEqual(body.sessions.map((session) => session.id), [first.id, middle.id, last.id]);
});

test("admins filter by class and teacher; teachers see only their classes even with another teacherId", async () => {
  const math = await addClass("Toán 9A", [teacher]);
  const literature = await addClass("Văn 9A", [otherTeacher]);
  const physics = await addClass("Lý 9A", [teacher, otherTeacher]);
  const a = (await addSession(math, "2026-12-28")).id;
  const b = (await addSession(literature, "2026-12-29")).id;
  const c = (await addSession(physics, "2026-12-30")).id;

  assert.deepEqual(await weekIds(""), [a, b, c]);
  assert.deepEqual(await weekIds("&classId=&teacherId="), [a, b, c]);
  assert.deepEqual(await weekIds(`&classId=${literature.id}`), [b]);
  assert.deepEqual(await weekIds(`&teacherId=${teacher.id}`), [a, c]);
  assert.deepEqual(await weekIds(`&classId=${physics.id}&teacherId=${teacher.id}`), [c]);
  assert.deepEqual(await weekIds(`&classId=${literature.id}&teacherId=${teacher.id}`), []);
  assert.equal((await getWeek(`?from=${FROM}&teacherId=abc`)).status, 400);

  assert.deepEqual(await weekIds("", "teacher"), [a, c]);
  assert.deepEqual(await weekIds(`&teacherId=${otherTeacher.id}`, "teacher"), [a, c]);
  assert.deepEqual(await weekIds("&teacherId=abc", "teacher"), [a, c]);
  assert.deepEqual(await weekIds(`&classId=${math.id}`, "teacher"), [a]);
  assert.equal((await getWeek(`?from=${FROM}&classId=${literature.id}`, "teacher")).status, 403);
});

test("the week carries cancellation, makeup and note fields", async () => {
  const math = await addClass("Toán 9A");
  const session = await addSession(math, "2026-12-28", "17:30", { location: "Phòng 1", notes: "Ôn tập" });
  await store.cancel(session.id, teacher.id);
  const makeup = await store.createMakeup(session.id, slot(math, "2026-12-30"), admin.id);
  await store.setCancelNotified(session.id, admin.id);

  const shared = { class_id: math.id, class_name: "Toán 9A", student_count: 0, marked_count: 0, record_count: 0, makeup_skipped: false };
  assert.deepEqual((await getWeek(`?from=${FROM}`)).body.sessions, [
    {
      ...shared, id: session.id, starts_at: "2026-12-28T17:30:00", ends_at: "2026-12-28T23:59:00", location: "Phòng 1", notes: "Ôn tập",
      cancelled: true, cancelled_by_name: "Cô Hà", cancel_notified: true, makeup: { id: makeup.id, starts_at: "2026-12-30T17:30:00", cancelled: false }, makeup_for: null,
    },
    {
      ...shared, id: makeup.id, starts_at: "2026-12-30T17:30:00", ends_at: "2026-12-30T23:59:00", location: "", notes: "",
      cancelled: false, cancelled_by_name: null, cancel_notified: false, makeup: null, makeup_for: { id: session.id, starts_at: "2026-12-28T17:30:00" },
    },
  ]);
});

test("a bad week start is rejected", async () => {
  for (const query of ["", "?from=", "?from=2026-13-01", "?from=abc", `?from=${FROM}&from=${FROM}`]) {
    assert.deepEqual(await getWeek(query), { status: 400, body: { error: "Ngày đầu tuần phải theo định dạng YYYY-MM-DD." } }, query);
  }
});
