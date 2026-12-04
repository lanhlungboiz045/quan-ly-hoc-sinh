import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabase } from "../db.js";
import { createStore } from "../store.js";

function fixture() {
  const db = createDatabase(":memory:");
  const store = createStore(db);
  const user = store.createUser({ username: "adminx", displayName: "Quản lý", passwordHash: "hash", passwordSalt: "salt", role: "ADMIN" });
  const classRow = store.createClass({ name: "Toán 9", monthlyFeeVnd: 500000 });
  const student = store.createStudent({ full_name: "Nguyễn Hà", contact_phone: "", address: "", notes: "" });
  const enrollment = store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-11-01" });
  return { db, store, user, classRow, student, enrollment };
}

test("attendance enforces class and effective enrollment date", () => {
  const { db, store, classRow, student, enrollment } = fixture();
  const otherClass = store.createClass({ name: "Văn 9" });
  const otherStudent = store.createStudent({ full_name: "Trần Bảo", contact_phone: "", address: "", notes: "" });
  const otherEnrollment = store.createEnrollment({ classId: otherClass.id, studentId: otherStudent.id, joinedOn: "2026-11-01" });
  const schedule = store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-04T09:00:00.000Z", ends_at: "2026-12-04T10:00:00.000Z" }, 1);
  assert.throws(() => store.saveAttendance({ scheduleId: schedule.id, enrollmentId: otherEnrollment.id, status: "PRESENT" }), /không thuộc lớp/);
  db.prepare("UPDATE enrollments SET joined_on = '2026-12-05' WHERE id = ?").run(enrollment.id);
  assert.throws(() => store.saveAttendance({ scheduleId: schedule.id, enrollmentId: enrollment.id, status: "PRESENT" }), /chưa\/không còn theo học/);
  assert.equal(store.listAttendance({ scheduleId: schedule.id }).length, 0);
  db.close();
});

test("overview applies attendance exclusions, weighted grades and payment totals", () => {
  const { db, store, user, classRow, enrollment } = fixture();
  const schedule = store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-04T09:00:00.000Z", ends_at: "2026-12-04T10:00:00.000Z" }, user.id);
  const attendanceEnrollments = [enrollment];
  for (const name of ["Lê Mai", "Đỗ Nam", "Vũ Hoa"]) {
    const student = store.createStudent({ full_name: name, contact_phone: "", address: "", notes: "" });
    attendanceEnrollments.push(store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-11-01" }));
  }
  for (const [index, status] of ["PRESENT", "LATE", "ABSENT", "EXCUSED"].entries()) store.saveAttendance({ scheduleId: schedule.id, enrollmentId: attendanceEnrollments[index].id, status });
  store.saveGrade(undefined, { enrollment_id: enrollment.id, title: "Bài 1", score: 8, max_score: 10, assessed_at: "2026-12-03", note: "" });
  store.saveGrade(undefined, { enrollment_id: enrollment.id, title: "Bài 2", score: 9, max_score: 20, assessed_at: "2026-12-10", note: "" });
  const payment = store.savePayment(undefined, { enrollment_id: enrollment.id, billing_month: "2026-12", due_amount_vnd: 500000, paid_amount_vnd: 200000, note: "" });
  assert.equal(payment.status, "PARTIAL");
  const report = store.reportOverview("2026-12");
  assert.equal(report.activeStudents, 4);
  assert.equal(report.activeClasses, 1);
  assert.equal(report.attendanceRate, 2 / 3);
  assert.equal(report.averageScore, 17 / 30);
  assert.equal(report.collectedVnd, 200000);
  assert.equal(report.outstandingVnd, 300000);
  assert.throws(() => store.savePayment(undefined, { enrollment_id: enrollment.id, billing_month: "2026-12", due_amount_vnd: 500000, paid_amount_vnd: 0 }), /UNIQUE constraint failed/);
  db.close();
});
