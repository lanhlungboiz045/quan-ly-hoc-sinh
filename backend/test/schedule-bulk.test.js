import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";
import { buildWeeklySessions } from "../../shared/weeklySessions.js";

let db;
let server;
let baseUrl;
let store;
let mine;
let outside;
const cookies = {};

before(async () => {
  db = await createTestDatabase();
  store = createStore(db);
  const { hash, salt } = await hashPassword("password-test-1");
  for (const [username, role] of [["admin", "ADMIN"], ["teacher", "TEACHER"]]) {
    await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ($1, $1, $2, $3, $4)", [username, hash, salt, role]);
  }
  mine = await store.createClass({ name: "Toán 9A", monthlyFeeVnd: 0 });
  outside = await store.createClass({ name: "Văn 9A", monthlyFeeVnd: 0 });
  const { rows: [teacher] } = await db.query("SELECT id FROM users WHERE username = 'teacher'");
  await db.query("INSERT INTO class_teachers(class_id, teacher_id) VALUES ($1, $2)", [mine.id, teacher.id]);
  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  for (const username of ["admin", "teacher"]) {
    const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password: "password-test-1" }) });
    cookies[username] = response.headers.get("set-cookie").split(";")[0];
  }
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

const bulk = (body, as = "admin") => fetch(`${baseUrl}/api/schedules/bulk`, {
  method: "POST",
  headers: { "content-type": "application/json", cookie: cookies[as] },
  body: JSON.stringify(body),
});
const at = (day, start = "17:30", end = "19:00") => ({ starts_at: `${day}T${start}`, ends_at: `${day}T${end}` });

test("weekly pattern becomes dated sessions across month and year ends", () => {
  // 28/12/2026 là thứ Hai.
  const sessions = buildWeeklySessions({
    from: "2026-12-28",
    to: "2027-01-06",
    slots: { 1: { start: "17:30", end: "19:00" }, 3: { start: "08:00", end: "09:30" } },
  });
  assert.deepEqual(sessions, [
    { starts_at: "2026-12-28T17:30", ends_at: "2026-12-28T19:00" },
    { starts_at: "2026-12-30T08:00", ends_at: "2026-12-30T09:30" },
    { starts_at: "2027-01-04T17:30", ends_at: "2027-01-04T19:00" },
    { starts_at: "2027-01-06T08:00", ends_at: "2027-01-06T09:30" },
  ]);
  const sunday = buildWeeklySessions({ from: "2027-01-01", to: "2027-01-07", slots: { 7: { start: "08:00", end: "09:00" } } });
  assert.deepEqual(sunday.map((item) => item.starts_at), ["2027-01-03T08:00"]);
  assert.deepEqual(buildWeeklySessions({ from: "2027-01-07", to: "2027-01-01", slots: { 1: { start: "08:00", end: "09:00" } } }), []);
});

test("creates every session at once and skips the ones that clash in the same class", async () => {
  const { rows: [{ id: adminId }] } = await db.query("SELECT id FROM users WHERE username = 'admin'");
  await store.createSchedule({ class_id: mine.id, starts_at: "2027-01-06T18:00:00", ends_at: "2027-01-06T19:30:00" }, adminId);
  await store.createSchedule({ class_id: outside.id, starts_at: "2027-01-04T17:30:00", ends_at: "2027-01-04T19:00:00" }, adminId);
  const body = { class_id: mine.id, location: "Phòng 1", notes: "", sessions: [at("2027-01-04"), at("2027-01-06"), at("2027-01-08"), at("2027-01-08", "19:00", "20:00")] };
  const response = await bulk(body);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { created: 3, skipped: 1 });
  const rows = (await store.listSchedules({ classId: mine.id })).filter((row) => row.location === "Phòng 1");
  assert.deepEqual(rows.map((row) => row.starts_at).sort(), ["2027-01-04T17:30:00", "2027-01-08T17:30:00", "2027-01-08T19:00:00"]);
  assert.ok(rows.every((row) => row.created_by));

  assert.deepEqual(await (await bulk(body)).json(), { created: 0, skipped: 4 });
});

test("rejects the whole batch when one session is wrong", async () => {
  const count = async () => (await store.listSchedules({ classId: mine.id })).length;
  const before = await count();
  for (const sessions of [
    undefined, [], "x", [null],
    [at("2027-02-01"), at("2027-02-30")],
    [at("2027-02-01"), at("2027-02-03", "19:00", "17:30")],
    Array.from({ length: 201 }, () => at("2027-02-01")),
  ]) {
    const response = await bulk({ class_id: mine.id, sessions });
    assert.equal(response.status, 400, JSON.stringify(sessions)?.slice(0, 80));
    assert.ok((await response.json()).error);
  }
  assert.equal(await count(), before);
});

test("teachers can only add sessions to their own classes", async () => {
  assert.equal((await bulk({ class_id: outside.id, sessions: [at("2027-03-01")] }, "teacher")).status, 403);
  assert.equal((await bulk({ class_id: mine.id, sessions: [at("2027-03-01")] }, "teacher")).status, 201);
});
