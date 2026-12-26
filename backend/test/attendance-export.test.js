import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

test("lists attendance with class and schedule fields for CSV export", async () => {
  const db = await createTestDatabase();
  try {
    const store = createStore(db);
    const admin = await store.createUser({ username: "admin", displayName: "Quản trị", passwordHash: "hash", passwordSalt: "salt", role: "ADMIN" });
    const classRow = await store.createClass({ name: "Toán 6A" });
    const student = await store.createStudent({ full_name: "Nguyễn Minh An", contact_phone: "", address: "", notes: "" });
    const enrollment = await store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-01-01" });
    const schedule = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-10T09:00:00.000Z", ends_at: "2026-12-10T10:00:00.000Z", location: "Phòng 1", notes: "" }, admin.id);
    await store.saveAttendance({ scheduleId: schedule.id, enrollmentId: enrollment.id, status: "PRESENT", note: "Có mặt" });
    const rows = await store.listAttendance();

    assert.deepEqual(rows, [{
    id: 1,
    schedule_id: schedule.id,
    enrollment_id: enrollment.id,
    status: "PRESENT",
    note: "Có mặt",
    recorded_at: rows[0].recorded_at,
    notified_at: null,
    notified_by: null,
    student_id: student.id,
    full_name: "Nguyễn Minh An",
    class_name: "Toán 6A",
    starts_at: "2026-12-10T09:00:00.000Z",
    }]);
  } finally {
    await db.close();
  }
});
