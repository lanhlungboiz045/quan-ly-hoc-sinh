import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabase } from "../db.js";
import { createStore, monthRange } from "../store.js";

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
  const { db, store, classRow, enrollment } = fixture();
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

test("trend reports fill six months and use calendar-safe month ranges", () => {
  assert.deepEqual(monthRange("2026-01"), ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]);
  assert.throws(() => monthRange("2026-13"), /không hợp lệ/);

  const { db, store, user, classRow, enrollment } = fixture();
  const januaryClass = store.createClass({ name: "Văn 9" });
  const presentStudent = store.createStudent({ full_name: "Có mặt" });
  const lateStudent = store.createStudent({ full_name: "Đi trễ" });
  const excusedStudent = store.createStudent({ full_name: "Có phép" });
  const excusedOnlyStudent = store.createStudent({ full_name: "Chỉ có phép" });
  const presentEnrollment = store.createEnrollment({ classId: januaryClass.id, studentId: presentStudent.id, joinedOn: "2025-01-01" });
  const lateEnrollment = store.createEnrollment({ classId: januaryClass.id, studentId: lateStudent.id, joinedOn: "2025-01-01" });
  const excusedEnrollment = store.createEnrollment({ classId: januaryClass.id, studentId: excusedStudent.id, joinedOn: "2025-01-01" });
  const excusedOnlyEnrollment = store.createEnrollment({ classId: classRow.id, studentId: excusedOnlyStudent.id, joinedOn: "2025-01-01" });
  const schedule = store.createSchedule({ class_id: januaryClass.id, starts_at: "2026-01-12T09:00:00.000Z", ends_at: "2026-01-12T10:00:00.000Z" }, user.id);
  const excusedSchedule = store.createSchedule({ class_id: classRow.id, starts_at: "2026-01-13T09:00:00.000Z", ends_at: "2026-01-13T10:00:00.000Z" }, user.id);
  store.saveAttendance({ scheduleId: schedule.id, enrollmentId: presentEnrollment.id, status: "PRESENT" });
  store.saveAttendance({ scheduleId: schedule.id, enrollmentId: lateEnrollment.id, status: "LATE" });
  store.saveAttendance({ scheduleId: schedule.id, enrollmentId: excusedEnrollment.id, status: "EXCUSED" });
  store.saveAttendance({ scheduleId: excusedSchedule.id, enrollmentId: excusedOnlyEnrollment.id, status: "EXCUSED" });
  store.savePayment(undefined, { enrollment_id: enrollment.id, billing_month: "2025-12", due_amount_vnd: 500000, paid_amount_vnd: 200000 });
  store.savePayment(undefined, { enrollment_id: enrollment.id, billing_month: "2026-01", due_amount_vnd: 600000, paid_amount_vnd: 600000 });

  const report = store.reportTrends("2026-01");
  assert.equal(report.revenue.length, 6);
  assert.deepEqual(report.revenue[0], { month: "2025-08", due_vnd: 0, paid_vnd: 0 });
  assert.deepEqual(report.revenue[4], { month: "2025-12", due_vnd: 500000, paid_vnd: 200000 });
  assert.deepEqual(report.revenue[5], { month: "2026-01", due_vnd: 600000, paid_vnd: 600000 });
  assert.deepEqual(report.attendanceByClass.map(({ class_name, rate }) => [class_name, rate]), [["Toán 9", 0], ["Văn 9", 1]]);
  db.close();
});
