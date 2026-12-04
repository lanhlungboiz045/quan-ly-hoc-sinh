import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabase } from "../db.js";
import { createStore } from "../store.js";

test("locking the final active admin is rejected and locks revoke sessions", () => {
  const db = createDatabase(":memory:");
  const store = createStore(db);
  const admin = store.createUser({ username: "admin1", displayName: "Quản lý", passwordHash: "hash", passwordSalt: "salt", role: "ADMIN" });
  const teacher = store.createUser({ username: "teacher1", displayName: "Giáo viên", passwordHash: "hash", passwordSalt: "salt", role: "TEACHER" });
  db.prepare("INSERT INTO sessions(user_id, token_hash, expires_at) VALUES (?, 'token-hash', '2030-01-01T00:00:00.000Z')").run(teacher.id);

  assert.throws(() => store.setUserActive(admin.id, false), /quản trị viên đang hoạt động cuối cùng/i);
  store.setUserActive(teacher.id, false);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?").get(teacher.id).count, 0);
  assert.throws(() => store.updateUserRole(teacher.id, "ADMIN"), /không thể thay đổi vai trò/i);
  db.close();
});

test("student list joins active class enrollments without duplicate rows", () => {
  const db = createDatabase(":memory:");
  const store = createStore(db);
  const student = store.createStudent({ full_name: "Nguyễn An", contact_phone: "0901", address: "Hà Nội", notes: "" });
  const first = store.createClass({ name: "Toán 7", monthlyFeeVnd: 100000 });
  const second = store.createClass({ name: "Văn 7", monthlyFeeVnd: 100000 });
  store.createEnrollment({ classId: first.id, studentId: student.id, joinedOn: "2026-01-01" });
  store.createEnrollment({ classId: second.id, studentId: student.id, joinedOn: "2026-01-01" });
  const rows = store.listStudents({ query: "Nguyễn" });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].classes.map((item) => item.name).sort(), ["Toán 7", "Văn 7"]);
  db.close();
});
