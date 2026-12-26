import assert from "node:assert/strict";
import process from "node:process";
import { test } from "node:test";
import { arrangeWeek, endAfter, makeupForm, needsMakeup, sessionStatus, shiftWeek, weekDays, weekStart } from "../src/features/schedules/weekState.js";

const today = "2026-12-26";
const session = {
  id: 1, starts_at: "2026-12-28T17:30:00", ends_at: "2026-12-28T19:00:00", student_count: 18, marked_count: 0,
  cancelled: false, makeup_skipped: false, makeup: null, makeup_for: null,
};

test("weeks start on Monday across new year", () => {
  assert.equal(weekStart("2027-01-03"), "2026-12-28");
  assert.equal(weekStart("2026-12-28"), "2026-12-28");
  assert.equal(weekStart("2027-01-01"), "2026-12-28");
  assert.equal(shiftWeek("2026-12-28", 1), "2027-01-04");
  assert.equal(shiftWeek("2027-01-04", -1), "2026-12-28");
  assert.deepEqual(weekDays("2026-12-28"), [
    "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03",
  ]);
});

test("sessions at the same time stack in one slot and 00:30 stays on its own day", () => {
  const evening = { ...session, id: 1 };
  const sameTime = { ...session, id: 2 };
  const midnight = { ...session, id: 3, starts_at: "2027-01-01T00:30:00", ends_at: "2027-01-01T01:30:00" };
  const { times, days } = arrangeWeek("2026-12-28", [evening, sameTime, midnight]);

  assert.deepEqual(times, ["00:30", "17:30"]);
  assert.deepEqual(days.map(({ day }) => day), weekDays("2026-12-28"));
  assert.deepEqual(days[0].slots, [{ time: "17:30", sessions: [evening, sameTime] }]);
  assert.deepEqual(days[3].slots, []);
  assert.deepEqual(days[4].slots, [{ time: "00:30", sessions: [midnight] }]);
});

test("status text covers every state", () => {
  const past = { ...session, starts_at: "2026-12-25T17:30:00" };
  const cancelled = { ...session, cancelled: true };
  const cases = [
    [{ ...cancelled, makeup: { id: 9, starts_at: "2027-01-02T08:00:00" } }, "Nghỉ · bù 02/01"],
    [{ ...cancelled, makeup: { id: 9, starts_at: "2027-01-02T08:00:00", cancelled: true } }, "Nghỉ · buổi bù 02/01 cũng nghỉ"],
    [{ ...cancelled, makeup_skipped: true }, "Nghỉ · không cần bù"],
    [cancelled, "Nghỉ · chưa xếp bù"],
    [{ ...cancelled, student_count: 0 }, "Nghỉ · chưa xếp bù"],
    [{ ...past, student_count: 0 }, "Chưa có học sinh"],
    [{ ...past, marked_count: 18 }, "✓ Đã điểm danh"],
    [{ ...session, marked_count: 18 }, "✓ Đã điểm danh"],
    [{ ...past, marked_count: 12 }, "! Thiếu điểm danh 12/18"],
    [past, "! Thiếu điểm danh 0/18"],
    [session, "18 em"],
    [{ ...session, starts_at: `${today}T07:00:00` }, "18 em"],
    [{ ...session, starts_at: `${today}T07:00:00`, marked_count: 12 }, "12/18 em"],
  ];
  for (const [value, expected] of cases) assert.equal(sessionStatus(value, today), expected);
});

test("only an unsettled cancellation needs a makeup", () => {
  assert.equal(needsMakeup(session), false);
  assert.equal(needsMakeup({ ...session, cancelled: true }), true);
  assert.equal(needsMakeup({ ...session, cancelled: true, makeup_skipped: true }), false);
  assert.equal(needsMakeup({ ...session, cancelled: true, makeup: { id: 9, starts_at: "2027-01-02T08:00:00" } }), false);
  // Buổi bù cũng nghỉ: chính buổi bù đó mới cần xử lý.
  assert.equal(needsMakeup({ ...session, cancelled: true, makeup: { id: 9, starts_at: "2027-01-02T08:00:00", cancelled: true } }), false);
});

test("a makeup form keeps class, room and length, and the end follows the start past midnight", () => {
  const cancelled = { ...session, class_id: 3, class_name: "Toán 9A", location: "Phòng 2", notes: "Mang máy tính", cancelled: true };
  assert.deepEqual(makeupForm(cancelled), {
    title: "Xếp buổi bù cho 28/12", makeup_for: 1, class_id: 3, class_name: "Toán 9A", location: "Phòng 2",
    starts_at: "", ends_at: "", notes: "", duration: 90,
  });
  assert.equal(makeupForm({ ...cancelled, starts_at: "2026-12-31T23:30:00", ends_at: "2027-01-01T01:00:00" }).duration, 90);
  assert.equal(endAfter("2027-01-02T23:00", 90), "2027-01-03T00:30");
  // Ô giờ đang trống, hoặc năm đang gõ dở quá bốn chữ số.
  assert.equal(endAfter("", 90), "");
  assert.equal(endAfter("20271-01-02T23:00", 90), "");
});

test("session times do not depend on the time zone of the machine", () => {
  const original = process.env.TZ;
  try {
    // Los Angeles bỏ qua 02:00–03:00 ngày 14/03/2027.
    process.env.TZ = "America/Los_Angeles";
    assert.equal(endAfter("2027-03-14T01:30", 90), "2027-03-14T03:00");
    assert.equal(makeupForm({ ...session, starts_at: "2027-03-14T01:30:00", ends_at: "2027-03-14T03:30:00" }).duration, 120);
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
