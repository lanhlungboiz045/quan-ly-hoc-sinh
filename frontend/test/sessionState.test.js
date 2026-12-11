import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildRecords,
  countMarked,
  draftFromRoster,
  groupSchedulesByClass,
  markAll,
  pickDefaultSchedule,
  schedulesOfClass,
  setNote,
  setStatus,
} from "../src/features/attendance/sessionState.js";

const roster = [
  { enrollment_id: 1, student_id: 10, full_name: "Nguyễn Văn An", status: "PRESENT", note: "" },
  { enrollment_id: 2, student_id: 11, full_name: "Trần Thị Bình", status: null, note: "Ốm" },
];

test("pickDefaultSchedule prefers the latest started session", () => {
  const now = Date.parse("2026-12-10T12:00:00");
  const schedules = [
    { id: 1, starts_at: "2026-12-01T19:00:00" },
    { id: 2, starts_at: "2026-12-08T19:00:00" },
    { id: 3, starts_at: "2026-12-15T19:00:00" },
  ];
  assert.equal(pickDefaultSchedule(schedules, now).id, 2);
  assert.equal(pickDefaultSchedule(schedules.slice(2), now).id, 3);
  assert.equal(pickDefaultSchedule([], now), undefined);
});

test("draftFromRoster keeps saved status and note, leaving unmarked blank", () => {
  const draft = draftFromRoster(roster);
  assert.equal(draft[1].status, "PRESENT");
  assert.equal(draft[2].status, "");
  assert.equal(draft[2].note, "Ốm");
});

test("setStatus and setNote do not overwrite each other", () => {
  let draft = draftFromRoster(roster);
  draft = setStatus(draft, 2, "EXCUSED");
  assert.equal(draft[2].status, "EXCUSED");
  assert.equal(draft[2].note, "Ốm");

  draft = setNote(draft, 2, "Ốm có phép");
  assert.equal(draft[2].status, "EXCUSED");
  assert.equal(draft[2].note, "Ốm có phép");
});

test("markAll marks everyone present but keeps notes", () => {
  const draft = markAll(roster, draftFromRoster(roster), "PRESENT");
  assert.equal(countMarked(draft), 2);
  assert.equal(draft[2].note, "Ốm");
});

test("countMarked ignores blank statuses and buildRecords skips them", () => {
  const draft = draftFromRoster(roster);
  assert.equal(countMarked(draft), 1);
  assert.deepEqual(buildRecords(draft), [{ enrollment_id: 1, status: "PRESENT", note: "" }]);

  const marked = setStatus(draft, 2, "ABSENT");
  assert.equal(countMarked(marked), 2);
  assert.deepEqual(
    buildRecords(marked).map((row) => row.enrollment_id),
    [1, 2],
  );
  assert.equal(typeof buildRecords(marked)[1].enrollment_id, "number");
});

// Hồi quy: "Buổi trước/Sau" từng duyệt mọi buổi sắp theo thời gian toàn hệ
// thống, nên bấm "Buổi trước" nhảy sang buổi của lớp khác cùng ngày.
const manyClasses = [
  { id: 1, class_id: 1, class_name: "Toán 9A", starts_at: "2026-12-04T19:00:00" },
  { id: 2, class_id: 2, class_name: "Văn 9B", starts_at: "2026-12-04T20:00:00" },
  { id: 3, class_id: 1, class_name: "Toán 9A", starts_at: "2026-12-05T19:00:00" },
  { id: 4, class_id: 1, class_name: "Toán 9A", starts_at: "2026-12-06T19:00:00" },
];

test("schedulesOfClass chỉ giữ các buổi của lớp đang chọn, sắp theo thời gian", () => {
  const rows = schedulesOfClass(manyClasses, 1);
  assert.deepEqual(
    rows.map((row) => row.id),
    [1, 3, 4],
  );
  assert.deepEqual(
    schedulesOfClass(manyClasses, "2").map((row) => row.id),
    [2],
  );
  assert.deepEqual(schedulesOfClass(manyClasses, undefined), []);
  assert.deepEqual(schedulesOfClass(undefined, 1), []);
});

test("groupSchedulesByClass nhóm theo id lớp, nhãn tên lớp và sắp thời gian trong nhóm", () => {
  const groups = groupSchedulesByClass(manyClasses);
  assert.deepEqual(
    groups.map((group) => group.className),
    ["Toán 9A", "Văn 9B"],
  );
  assert.deepEqual(
    groups[0].items.map((row) => row.id),
    [1, 3, 4],
  );
  assert.deepEqual(
    groups[1].items.map((row) => row.id),
    [2],
  );
});
