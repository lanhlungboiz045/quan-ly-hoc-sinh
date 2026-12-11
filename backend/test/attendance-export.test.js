import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabase } from "../db.js";
import { createStore } from "../store.js";

test("lists attendance with class and schedule fields for CSV export", () => {
  const db = createDatabase(":memory:");
  const store = createStore(db);
  const admin = store.createUser({ username: "admin", displayName: "Quản trị", passwordHash: "hash", passwordSalt: "salt", role: "ADMIN" });
  const classRow = store.createClass({ name: "Toán 6A" });
  const student = store.createStudent({ full_name: "Nguyễn Minh An", contact_phone: "", address: "", notes: "" });
  const enrollment = store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-01-01" });
  const schedule = store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-10T09:00:00.000Z", ends_at: "2026-12-10T10:00:00.000Z", location: "Phòng 1", notes: "" }, admin.id);
  store.saveAttendance({ scheduleId: schedule.id, enrollmentId: enrollment.id, status: "PRESENT", note: "Có mặt" });

  assert.deepEqual(store.listAttendance(), [{
    id: 1,
    schedule_id: schedule.id,
    enrollment_id: enrollment.id,
    status: "PRESENT",
    note: "Có mặt",
    recorded_at: store.listAttendance()[0].recorded_at,
    student_id: student.id,
    full_name: "Nguyễn Minh An",
    class_name: "Toán 6A",
    starts_at: "2026-12-10T09:00:00.000Z",
  }]);
  db.close();
});
