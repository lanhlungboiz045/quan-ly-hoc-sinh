import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

test("locking the final active admin is rejected and locks revoke sessions", async () => {
  const db = await createTestDatabase();
  try {
    const store = createStore(db);
    const admin = await store.createUser({ username: "admin1", displayName: "Quản lý", passwordHash: "hash", passwordSalt: "salt", role: "ADMIN" });
    const teacher = await store.createUser({ username: "teacher1", displayName: "Giáo viên", passwordHash: "hash", passwordSalt: "salt", role: "TEACHER" });
    await db.query("INSERT INTO sessions(user_id, token_hash, expires_at) VALUES ($1, 'token-hash', '2030-01-01T00:00:00.000Z')", [teacher.id]);

    await assert.rejects(store.setUserActive(admin.id, false), /quản trị viên đang hoạt động cuối cùng/i);
    await store.setUserActive(teacher.id, false);
    const sessions = await db.query("SELECT COUNT(*) AS count FROM sessions WHERE user_id = $1", [teacher.id]);
    assert.equal(sessions.rows[0].count, 0);
    assert.throws(() => store.updateUserRole(teacher.id, "ADMIN"), /không thể thay đổi vai trò/i);
  } finally {
    await db.close();
  }
});

test("student list joins active class enrollments without duplicate rows or N+1 queries", async () => {
  const db = await createTestDatabase();
  try {
    const store = createStore(db);
    const student = await store.createStudent({ full_name: "Nguyễn An", contact_phone: "0901", address: "Hà Nội", notes: "" });
    const unenrolled = await store.createStudent({ full_name: "Nguyễn Bình", contact_phone: "0902", address: "Hà Nội", notes: "" });
    const first = await store.createClass({ name: "Toán 7", monthlyFeeVnd: 100000 });
    const second = await store.createClass({ name: "Văn 7", monthlyFeeVnd: 100000 });
    await store.createEnrollment({ classId: first.id, studentId: student.id, joinedOn: "2026-01-01" });
    await store.createEnrollment({ classId: second.id, studentId: student.id, joinedOn: "2026-01-01" });

    let queryCount = 0;
    const originalQuery = db.query.bind(db);
    db.query = (...args) => {
      queryCount += 1;
      return originalQuery(...args);
    };
    const rows = await store.listStudents({ query: "Nguyễn" });
    assert.equal(queryCount, 1);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.find((row) => row.id === student.id).classes.map((item) => item.name), ["Toán 7", "Văn 7"]);
    assert.deepEqual(rows.find((row) => row.id === unenrolled.id).classes, []);
  } finally {
    await db.close();
  }
});

test("deactivating a student closes active enrollments and preserves enrollment history", async () => {
  const db = await createTestDatabase();
  try {
    const store = createStore(db, { today: () => "2026-02-15" });
    const first = await store.createClass({ name: "Lớp có học sinh" });
    const empty = await store.createClass({ name: "Lớp trống" });
    const teachers = [];
    for (const username of ["teacher-a", "teacher-b"]) {
      teachers.push(await store.createUser({ username, displayName: username, passwordHash: "hash", passwordSalt: "salt", role: "TEACHER" }));
    }
    await store.assignTeachers(first.id, teachers.map((teacher) => teacher.id));
    const active = await store.createStudent({ full_name: "Đang học" });
    const withdrawn = await store.createStudent({ full_name: "Đã rút lớp" });
    const inactive = await store.createStudent({ full_name: "Đã nghỉ học" });
    const futureStudent = await store.createStudent({ full_name: "Sắp nhập học" });
    const enroll = (student) => store.createEnrollment({ classId: first.id, studentId: student.id, joinedOn: "2026-01-01" });
    const activeEnrollment = await enroll(active);
    const withdrawnEnrollment = await enroll(withdrawn);
    await enroll(inactive);
    const futureEnrollment = await store.createEnrollment({ classId: first.id, studentId: futureStudent.id, joinedOn: "2026-03-01" });
    await store.leaveEnrollment(withdrawnEnrollment.id, "2026-02-01");
    await store.setStudentStatus(inactive.id, "INACTIVE");
    await store.setStudentStatus(futureStudent.id, "INACTIVE");

    let classes = await store.listClasses({ includeInactive: true });
    assert.equal(classes.find((row) => row.id === first.id).student_count, 1);
    assert.equal(classes.find((row) => row.id === first.id).teachers.length, 2);
    assert.equal(classes.find((row) => row.id === empty.id).student_count, 0);
    const closed = (await store.listEnrollments({ studentId: inactive.id }))[0];
    assert.equal(closed.status, "INACTIVE");
    assert.equal(closed.left_on, "2026-02-15");
    const futureClosed = (await store.listEnrollments({ studentId: futureStudent.id }))[0];
    assert.equal(futureClosed.id, futureEnrollment.id);
    assert.equal(futureClosed.left_on, "2026-02-15");

    await store.leaveEnrollment(activeEnrollment.id, "2026-02-01");
    assert.equal((await store.listClasses()).find((row) => row.id === first.id).student_count, 0);
    await store.createEnrollment({ classId: first.id, studentId: active.id, joinedOn: "2026-03-01" });
    assert.equal((await store.listClasses()).find((row) => row.id === first.id).student_count, 1);
    await store.setStudentStatus(inactive.id, "ACTIVE");
    assert.equal((await store.listClasses()).find((row) => row.id === first.id).student_count, 1);

    await store.updateClass(first.id, { name: "Lớp có học sinh", isActive: false });
    assert.equal((await store.listClasses()).some((row) => row.id === first.id), false);
    classes = await store.listClasses({ includeInactive: true });
    assert.equal(classes.find((row) => row.id === first.id).student_count, 1);
    assert.equal((await store.listStudents({ classId: first.id })).length, 1);
  } finally {
    await db.close();
  }
});
