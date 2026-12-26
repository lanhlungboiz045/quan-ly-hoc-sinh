import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";
import { checkField, checkRecord, normalizePhone, rules } from "../../shared/validation.js";

const today = "2026-12-26";
const check = (resource, field, value) => checkField(rules[resource][field], value, { today });

test("phone numbers are normalized and must be real Vietnamese numbers", () => {
  assert.equal(normalizePhone(912345678), "0912345678");
  for (const [input, expected] of [
    ["", ""],
    ["091 234.5678", "0912345678"],
    ["+84 912 345 678", "0912345678"],
    ["0229 3871 234", "02293871234"],
    ["0912345678 / 0387654321", "0912345678 / 0387654321"],
  ]) assert.deepEqual(check("students", "contact_phone", input), { value: expected });
  for (const bad of ["0901", "03512345678", "0012345678", "chưa có", "0912345678 / 12"]) {
    assert.match(check("students", "contact_phone", bad).error, /Điện thoại/, bad);
  }
});

test("dates must exist, stay out of the future and give a plausible age", () => {
  assert.deepEqual(check("students", "date_of_birth", "2012-02-29"), { value: "2012-02-29" });
  for (const bad of ["2012-02-30", "29/02/2012", "2026-12-27", "2021-01-01", "1912-01-01"]) {
    assert.ok(check("students", "date_of_birth", bad).error, bad);
  }
  assert.ok(check("grades", "assessed_at", "2026-12-27").error);
  assert.deepEqual(check("grades", "assessed_at", today), { value: today });
  assert.ok(check("payments", "billing_month", "0000-01").error);
});

test("text fields reject wrong types, control characters and overlong values", () => {
  assert.deepEqual(check("students", "full_name", "  Lê   Thị An "), { value: "Lê Thị An" });
  assert.deepEqual(check("students", "notes", "dòng 1\ndòng 2"), { value: "dòng 1\ndòng 2" });
  for (const bad of ["", "   ", "123", "An<b>", "An\u0000", 5, "a".repeat(101)]) {
    assert.ok(check("students", "full_name", bad).error, String(bad));
  }
  assert.match(check("students", "address", "a".repeat(256)).error, /255 ký tự/);
  assert.deepEqual(check("students", "gender", "nu"), { value: "Nữ" });
  assert.ok(check("students", "gender", "Invalid Date").error);
  assert.ok(check("users", "username", "cô an").error);
  assert.ok(check("users", "password", "ngan").error);
  assert.ok(check("users", "password", 1234567890).error);
  assert.deepEqual(check("users", "password", " mat khau dai "), { value: " mat khau dai " });
});

test("roster text columns only accept content that fits the column", () => {
  const good = {
    full_name: ["Lê Thị An", "Nguyễn An (B)"],
    call_name: ["Anh", "Anh2"],
    school_class: ["9", "9A2", "8B"],
    school_name: ["Bình Mẫu - CH", "Bình Mẫu - 1"],
    parent_name: ["Lê Văn Bố", "Lê Văn Bố (ông)"],
    address: ["Tân Mẫu", "Số 5/12, thôn Đông"],
    registered_subjects: ["Văn", "Toán, Văn"],
  };
  const bad = {
    full_name: ["An 12345", "An!!!"],
    call_name: ["123", "@@"],
    school_class: ["abc", "12A", "9@", "lớp chín"],
    school_name: ["123", "<b>x</b>"],
    parent_name: ["0912345678", "Bố 1"],
    address: ["123", "???"],
    registered_subjects: ["1", "Văn 123", "x@y"],
  };
  for (const [field, values] of Object.entries(good)) {
    for (const value of values) assert.deepEqual(check("students", field, value), { value }, field);
  }
  for (const [field, values] of Object.entries(bad)) {
    for (const value of values) assert.ok(check("students", field, value).error, `${field}: ${value}`);
  }
});

test("fields that depend on each other are checked together", () => {
  const time = (starts_at, ends_at) => checkRecord("schedules", { class_id: 1, starts_at, ends_at }).errors;
  assert.deepEqual(time("2026-12-05T19:00:00", "2026-12-05T20:30:00"), {});
  assert.match(time("2026-12-05T19:00:00", "2026-12-05T18:00:00").ends_at, /sau/);
  assert.match(time("2026-12-05T19:00:00", "2026-12-06T20:30:00").ends_at, /12 giờ/);
  const grade = { enrollment_id: 1, title: "Bài 1", assessed_at: today };
  assert.ok(checkRecord("grades", { ...grade, score: 11, max_score: 10 }, { today }).errors.score);
  const payment = { enrollment_id: 1, billing_month: "2026-12", due_amount_vnd: 100, paid_amount_vnd: 200 };
  assert.ok(checkRecord("payments", payment, { today }).errors.paid_amount_vnd);
});

test("API rejects invalid fields with 400 and still lets old records be edited", async (t) => {
  const db = await createTestDatabase();
  const store = createStore(db);
  const { hash, salt } = await hashPassword("password-test-1");
  await store.createUser({ username: "admin", displayName: "Admin", passwordHash: hash, passwordSalt: salt, role: "ADMIN" });
  const teacher = await store.createUser({ username: "cô an", displayName: "Cô An", passwordHash: hash, passwordSalt: salt, role: "TEACHER" });
  const classRow = await store.createClass({ name: "Văn 9", gradeLevel: 9 });
  const student = await store.createStudent({ full_name: "Lê An", contact_phone: "0901", address: "Thôn Đông" });
  const enrollment = await store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-01-01" });
  const server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });
  let cookie = "";
  const call = (method, path, body) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    method, headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body),
  });
  const login = await call("POST", "/auth/login", { username: "admin", password: "password-test-1" });
  cookie = login.headers.get("set-cookie").split(";")[0];

  const schedule = { class_id: classRow.id, starts_at: "2026-12-05T19:00:00", ends_at: "2026-12-05T20:30:00" };
  // Bài hợp lệ, mỗi ca dưới đây chỉ đổi đúng một ô.
  const grades = ({ assessed_at = "2026-01-05", score = 8, note = "" } = {}) => ["PUT", `/classes/${classRow.id}/grades`, {
    original: null,
    assessment: { title: "Bài 1", max_score: 10, assessed_at },
    entries: [{ student_id: student.id, grade_id: null, score, note }],
  }];
  const payment = { enrollment_id: enrollment.id, billing_month: "2026-01", due_amount_vnd: 100000, paid_amount_vnd: 0 };
  const bad = [
    ["POST", "/students", { full_name: "Lê B", contact_phone: "0901" }],
    ["POST", "/students", { full_name: "Lê B", gender: "khác" }],
    ["POST", "/students", { full_name: "Lê B", address: 5 }],
    ["POST", "/students", { full_name: "Lê B\u0000" }],
    ["PATCH", `/students/${student.id}`, { contact_phone: "0902" }],
    ["PATCH", "/students/99999999999", { full_name: "Lê B" }],
    ["POST", `/classes/${classRow.id}/roster`, { full_name: "123" }],
    ["POST", "/classes", { name: "a".repeat(101) }],
    ["POST", "/classes", { name: "Lớp mới", description: 5 }],
    ["POST", "/classes", { name: "Lớp mới", monthly_fee_vnd: 100_000_001 }],
    ["PATCH", `/classes/${classRow.id}`, { name: "Văn 9", is_active: "false" }],
    ["PUT", `/classes/${classRow.id}/teachers`, { teacher_ids: ["abc"] }],
    ["POST", "/enrollments", { class_id: classRow.id, student_id: student.id, joined_on: "0000-01-01" }],
    ["POST", "/schedules", { ...schedule, starts_at: "1" }],
    ["POST", "/schedules", { ...schedule, location: "a".repeat(151) }],
    grades({ assessed_at: "2099-01-01" }),
    grades({ score: 8.123 }),
    grades({ note: "a".repeat(1001) }),
    ["POST", "/payments", { ...payment, paid_at: "2099-01-01" }],
    ["POST", "/payments", { ...payment, note: ["x"] }],
    ["POST", "/payments/generate", { class_id: classRow.id, billing_month: "0000-01" }],
    ["POST", "/users", { username: "có dấu", display_name: "Cô B", password: "password-test-1" }],
    ["PATCH", `/users/${teacher.id}`, { username: "cô an", display_name: "Cô An", password: 1234567890 }],
  ];
  for (const [method, path, body] of bad) {
    const response = await call(method, path, body);
    assert.equal(response.status, 400, `${method} ${path} ${JSON.stringify(body).slice(0, 90)}`);
    assert.ok((await response.json()).error);
  }

  assert.equal((await call(...grades())).status, 200);

  // Dữ liệu cũ chưa đúng quy tắc không được chặn việc sửa các ô khác.
  const edited = await call("PATCH", `/students/${student.id}`, { contact_phone: "0901", address: "Thôn Đoài" });
  assert.equal(edited.status, 200);
  assert.equal((await edited.json()).address, "Thôn Đoài");
  assert.equal((await call("PATCH", `/users/${teacher.id}`, { username: "cô an", display_name: "Cô An Mới" })).status, 200);

  const session = await (await call("POST", "/schedules", schedule)).json();
  const attendance = { records: [{ enrollment_id: enrollment.id, status: "PRESENT", note: "a".repeat(501) }] };
  assert.equal((await call("PUT", `/attendance/session/${session.id}`, attendance)).status, 400);

  // Mật khẩu lưu đúng như đã gõ, kể cả khoảng trắng ở hai đầu.
  const password = " mat khau dai ";
  assert.equal((await call("POST", "/users", { username: "giaovien", display_name: "Cô C", password })).status, 201);
  assert.equal((await call("POST", "/auth/login", { username: "giaovien", password })).status, 200);
});
