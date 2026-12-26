import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

let db;
let server;
let baseUrl;
let cookie;
let store;
let classRow;
let otherClass;
let enrollment;
let otherEnrollment;

const pad = (value) => String(value).padStart(2, "0");
const localWallClock = (value) => {
  const date = new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

before(async () => {
  db = await createTestDatabase();
  const credentials = await hashPassword("password-test-admin-1");
  await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('admin', 'Quản lý', $1, $2, 'ADMIN')", [credentials.hash, credentials.salt]);
  store = createStore(db);
  classRow = await store.createClass({ name: "Toán 9A", monthlyFeeVnd: 500000 });
  otherClass = await store.createClass({ name: "Văn 9A", monthlyFeeVnd: 400000 });
  const first = await store.createStudent({ full_name: "Nguyễn Văn A", contact_phone: "", address: "", notes: "" });
  const second = await store.createStudent({ full_name: "Trần Thị B", contact_phone: "", address: "", notes: "" });
  enrollment = await store.createEnrollment({ classId: classRow.id, studentId: first.id, joinedOn: "2026-12-01" });
  otherEnrollment = await store.createEnrollment({ classId: classRow.id, studentId: second.id, joinedOn: "2026-12-01" });
  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "admin", password: "password-test-admin-1" }) });
  cookie = login.headers.get("set-cookie").split(";")[0];
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, { ...options, headers: { "content-type": "application/json", cookie, ...options.headers } });
}

async function createSchedule(body) {
  return request("/api/schedules", { method: "POST", body: JSON.stringify({ class_id: classRow.id, location: "", notes: "", ...body }) });
}

test("giữ nguyên giờ địa phương khi tạo rồi sửa buổi học", async () => {
  const created = await createSchedule({ starts_at: "2026-12-10T19:00", ends_at: "2026-12-10T20:30" });
  assert.equal(created.status, 201);
  const schedule = await created.json();
  assert.equal(schedule.starts_at, "2026-12-10T19:00:00");
  assert.equal(schedule.ends_at, "2026-12-10T20:30:00");

  // Mở form sửa rồi lưu lại đúng giá trị đang thấy: không được lệch giờ.
  const reopened = `${schedule.starts_at.slice(0, 16)}`;
  const updated = await request(`/api/schedules/${schedule.id}`, {
    method: "PATCH",
    body: JSON.stringify({ class_id: classRow.id, starts_at: reopened, ends_at: schedule.ends_at.slice(0, 16) }),
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).starts_at, "2026-12-10T19:00:00");
});

test("quy đổi mốc ISO cũ sang giờ địa phương của máy chủ", async () => {
  const legacy = "2026-12-10T09:00:00.000Z";
  const created = await createSchedule({ starts_at: legacy, ends_at: "2026-12-10T10:00:00.000Z" });
  assert.equal(created.status, 201);
  const schedule = await created.json();
  assert.equal(schedule.starts_at, localWallClock(legacy));
});

test("từ chối giờ học không hợp lệ hoặc kết thúc trước khi bắt đầu", async () => {
  assert.equal((await createSchedule({ starts_at: "2026-02-31T10:00", ends_at: "2026-02-31T11:00" })).status, 400);
  assert.equal((await createSchedule({ starts_at: "2026-12-10T10:00", ends_at: "2026-12-10T09:00" })).status, 400);
  assert.equal((await createSchedule({ starts_at: "ngày mai", ends_at: "2026-12-10T09:00" })).status, 400);
});

test("buổi học sáng sớm tính đúng ngày và tháng theo giờ địa phương", async () => {
  // 00:30 ngày 01/12 giờ Việt Nam từng bị lưu thành 30/11 UTC và chặn điểm danh.
  const created = await createSchedule({ starts_at: "2026-12-01T00:30", ends_at: "2026-12-01T02:00" });
  assert.equal(created.status, 201);
  const schedule = await created.json();

  const attendance = await request("/api/attendance", { method: "POST", body: JSON.stringify({ schedule_id: schedule.id, enrollment_id: enrollment.id, status: "PRESENT" }) });
  assert.equal(attendance.status, 201);

  const report = await (await request("/api/reports/overview?month=2026-12")).json();
  assert.equal(report.attendanceRate, 1);
});

test("sửa điểm danh cập nhật đúng bản ghi thay vì tạo bản ghi mới", async () => {
  const schedule = await (await createSchedule({ starts_at: "2026-12-12T09:00", ends_at: "2026-12-12T10:00" })).json();
  const created = await (await request("/api/attendance", { method: "POST", body: JSON.stringify({ schedule_id: schedule.id, enrollment_id: enrollment.id, status: "ABSENT" }) })).json();

  const updated = await request(`/api/attendance/${created.id}`, { method: "PATCH", body: JSON.stringify({ schedule_id: schedule.id, enrollment_id: otherEnrollment.id, status: "PRESENT", note: "Đổi học sinh" }) });
  assert.equal(updated.status, 200);
  const row = await updated.json();
  assert.equal(row.id, created.id);
  assert.equal(row.enrollment_id, otherEnrollment.id);

  const rows = await (await request(`/api/attendance?scheduleId=${schedule.id}`)).json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, created.id);
  assert.equal(rows[0].full_name, "Trần Thị B");
});

test("sửa điểm danh không tồn tại trả 404", async () => {
  const response = await request("/api/attendance/999", { method: "PATCH", body: JSON.stringify({ schedule_id: 1, enrollment_id: enrollment.id, status: "PRESENT" }) });
  assert.equal(response.status, 404);
});

test("chặn chuyển buổi học sang lớp khác khi đã có điểm danh", async () => {
  const schedule = await (await createSchedule({ starts_at: "2026-12-15T09:00", ends_at: "2026-12-15T10:00" })).json();
  await request("/api/attendance", { method: "POST", body: JSON.stringify({ schedule_id: schedule.id, enrollment_id: enrollment.id, status: "PRESENT" }) });

  const blocked = await request(`/api/schedules/${schedule.id}`, {
    method: "PATCH",
    body: JSON.stringify({ class_id: otherClass.id, starts_at: "2026-12-15T09:00", ends_at: "2026-12-15T10:00" }),
  });
  assert.equal(blocked.status, 409);
  assert.match((await blocked.json()).error, /điểm danh/i);
  assert.equal((await store.getSchedule(schedule.id)).class_id, classRow.id);

  // Đổi giờ trong cùng lớp vẫn được phép.
  const moved = await request(`/api/schedules/${schedule.id}`, {
    method: "PATCH",
    body: JSON.stringify({ class_id: classRow.id, starts_at: "2026-12-15T18:00", ends_at: "2026-12-15T19:30" }),
  });
  assert.equal(moved.status, 200);
});

test("chặn xoá buổi học đã có điểm danh", async () => {
  const schedule = await (await createSchedule({ starts_at: "2026-12-16T09:00", ends_at: "2026-12-16T10:00" })).json();
  await request("/api/attendance", { method: "POST", body: JSON.stringify({ schedule_id: schedule.id, enrollment_id: enrollment.id, status: "LATE" }) });
  const blocked = await request(`/api/schedules/${schedule.id}`, { method: "DELETE" });
  assert.equal(blocked.status, 409);
  assert.match((await blocked.json()).error, /điểm danh/i);
});

test("trả 400 khi lớp không hợp lệ thay vì treo request", async () => {
  const response = await fetch(`${baseUrl}/api/schedules`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ class_id: null, starts_at: "2026-12-10T09:00", ends_at: "2026-12-10T10:00" }),
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(response.status, 400);
});

test("kiểm tra định dạng các trường ngày", async () => {
  const student = await request("/api/students", { method: "POST", body: JSON.stringify({ full_name: "Ngày sai", date_of_birth: "not-a-date" }) });
  assert.equal(student.status, 400);

  const saveGrades = (assessedAt) => request(`/api/classes/${classRow.id}/grades`, {
    method: "PUT",
    body: JSON.stringify({
      original: null,
      assessment: { title: "Kiểm tra", max_score: 10, assessed_at: assessedAt },
      entries: [{ student_id: enrollment.student_id, grade_id: null, score: 5, note: "" }],
    }),
  });
  const grade = await saveGrades("hôm qua");
  assert.equal(grade.status, 400);

  const payment = await request("/api/payments", { method: "POST", body: JSON.stringify({ enrollment_id: enrollment.id, billing_month: "2026-12", due_amount_vnd: 500000, paid_amount_vnd: 100000, paid_at: "31/12/2026" }) });
  assert.equal(payment.status, 400);

  const validGrade = await saveGrades("2026-12-09");
  assert.equal(validGrade.status, 200);
});
