import assert from "node:assert/strict";
import { test } from "node:test";
import { arrangeWeek, needsMakeup, sessionStatus, shiftWeek, weekDays, weekStart } from "../src/features/schedules/weekState.js";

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
});
