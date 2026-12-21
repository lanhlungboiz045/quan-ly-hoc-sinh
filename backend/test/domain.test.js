import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore, monthRange } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

async function fixture() {
  const db = await createTestDatabase();
  const store = createStore(db);
  const user = await store.createUser({ username: "adminx", displayName: "Quản lý", passwordHash: "hash", passwordSalt: "salt", role: "ADMIN" });
  const classRow = await store.createClass({ name: "Toán 9", monthlyFeeVnd: 500000 });
  const student = await store.createStudent({ full_name: "Nguyễn Hà", contact_phone: "", address: "", notes: "" });
  const enrollment = await store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-11-01" });
  return { db, store, user, classRow, student, enrollment };
}

test("attendance enforces class and effective enrollment date", async () => {
  const { db, store, classRow, enrollment } = await fixture();
  try {
    const otherClass = await store.createClass({ name: "Văn 9" });
    const otherStudent = await store.createStudent({ full_name: "Trần Bảo", contact_phone: "", address: "", notes: "" });
    const otherEnrollment = await store.createEnrollment({ classId: otherClass.id, studentId: otherStudent.id, joinedOn: "2026-11-01" });
    const schedule = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-04T09:00:00.000Z", ends_at: "2026-12-04T10:00:00.000Z" }, 1);
    await assert.rejects(store.saveAttendance({ scheduleId: schedule.id, enrollmentId: otherEnrollment.id, status: "PRESENT" }), /không thuộc lớp/);
    await db.query("UPDATE enrollments SET joined_on = '2026-12-05' WHERE id = $1", [enrollment.id]);
    await assert.rejects(store.saveAttendance({ scheduleId: schedule.id, enrollmentId: enrollment.id, status: "PRESENT" }), /chưa\/không còn theo học/);
    assert.equal((await store.listAttendance({ scheduleId: schedule.id })).length, 0);
  } finally {
    await db.close();
  }
});

test("overview applies attendance exclusions, weighted grades and payment totals", async () => {
  const { db, store, user, classRow, enrollment } = await fixture();
  try {
    const schedule = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-12-04T09:00:00.000Z", ends_at: "2026-12-04T10:00:00.000Z" }, user.id);
    const attendanceEnrollments = [enrollment];
    for (const name of ["Lê Mai", "Đỗ Nam", "Vũ Hoa"]) {
      const student = await store.createStudent({ full_name: name, contact_phone: "", address: "", notes: "" });
      attendanceEnrollments.push(await store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-11-01" }));
    }
    for (const [index, status] of ["PRESENT", "LATE", "ABSENT", "EXCUSED"].entries()) {
      await store.saveAttendance({ scheduleId: schedule.id, enrollmentId: attendanceEnrollments[index].id, status });
    }
    await store.saveGrade(undefined, { enrollment_id: enrollment.id, title: "Bài 1", score: 8, max_score: 10, assessed_at: "2026-12-03", note: "" });
    await store.saveGrade(undefined, { enrollment_id: enrollment.id, title: "Bài 2", score: 9, max_score: 20, assessed_at: "2026-12-10", note: "" });
    const payment = await store.savePayment(undefined, { enrollment_id: enrollment.id, billing_month: "2026-12", due_amount_vnd: 500000, paid_amount_vnd: 200000, note: "" });
    assert.equal(payment.status, "PARTIAL");
    const report = await store.reportOverview("2026-12");
    assert.equal(report.activeStudents, 4);
    assert.equal(report.activeClasses, 1);
    assert.equal(report.attendanceRate, 2 / 3);
    assert.equal(report.averageScore, 17 / 30);
    assert.equal(report.collectedVnd, 200000);
    assert.equal(report.outstandingVnd, 300000);
    await assert.rejects(
      store.savePayment(undefined, { enrollment_id: enrollment.id, billing_month: "2026-12", due_amount_vnd: 500000, paid_amount_vnd: 0 }),
      (error) => error.code === "23505",
    );
  } finally {
    await db.close();
  }
});

test("trend reports fill six months and use calendar-safe month ranges", async () => {
  assert.deepEqual(monthRange("2026-01"), ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]);
  assert.throws(() => monthRange("2026-13"), /không hợp lệ/);

  const { db, store, user, classRow, enrollment } = await fixture();
  try {
    const januaryClass = await store.createClass({ name: "Văn 9" });
    const presentStudent = await store.createStudent({ full_name: "Có mặt" });
    const lateStudent = await store.createStudent({ full_name: "Đi trễ" });
    const excusedStudent = await store.createStudent({ full_name: "Có phép" });
    const excusedOnlyStudent = await store.createStudent({ full_name: "Chỉ có phép" });
    const presentEnrollment = await store.createEnrollment({ classId: januaryClass.id, studentId: presentStudent.id, joinedOn: "2025-01-01" });
    const lateEnrollment = await store.createEnrollment({ classId: januaryClass.id, studentId: lateStudent.id, joinedOn: "2025-01-01" });
    const excusedEnrollment = await store.createEnrollment({ classId: januaryClass.id, studentId: excusedStudent.id, joinedOn: "2025-01-01" });
    const excusedOnlyEnrollment = await store.createEnrollment({ classId: classRow.id, studentId: excusedOnlyStudent.id, joinedOn: "2025-01-01" });
    const schedule = await store.createSchedule({ class_id: januaryClass.id, starts_at: "2026-01-12T09:00:00.000Z", ends_at: "2026-01-12T10:00:00.000Z" }, user.id);
    const excusedSchedule = await store.createSchedule({ class_id: classRow.id, starts_at: "2026-01-13T09:00:00.000Z", ends_at: "2026-01-13T10:00:00.000Z" }, user.id);
    await store.saveAttendance({ scheduleId: schedule.id, enrollmentId: presentEnrollment.id, status: "PRESENT" });
    await store.saveAttendance({ scheduleId: schedule.id, enrollmentId: lateEnrollment.id, status: "LATE" });
    await store.saveAttendance({ scheduleId: schedule.id, enrollmentId: excusedEnrollment.id, status: "EXCUSED" });
    await store.saveAttendance({ scheduleId: excusedSchedule.id, enrollmentId: excusedOnlyEnrollment.id, status: "EXCUSED" });
    await store.savePayment(undefined, { enrollment_id: enrollment.id, billing_month: "2025-12", due_amount_vnd: 500000, paid_amount_vnd: 200000 });
    await store.savePayment(undefined, { enrollment_id: enrollment.id, billing_month: "2026-01", due_amount_vnd: 600000, paid_amount_vnd: 600000 });

    const report = await store.reportTrends("2026-01");
    assert.equal(report.revenue.length, 6);
    assert.deepEqual(report.revenue[0], { month: "2025-08", due_vnd: 0, paid_vnd: 0 });
    assert.deepEqual(report.revenue[4], { month: "2025-12", due_vnd: 500000, paid_vnd: 200000 });
    assert.deepEqual(report.revenue[5], { month: "2026-01", due_vnd: 600000, paid_vnd: 600000 });
    assert.deepEqual(report.attendanceByClass.map(({ class_name, rate }) => [class_name, rate]), [["Toán 9", 0], ["Văn 9", 1]]);
  } finally {
    await db.close();
  }
});
