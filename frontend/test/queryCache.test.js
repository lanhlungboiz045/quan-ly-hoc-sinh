import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createQueryClient,
  keys,
  affectedKeys,
  invalidateRelated,
  optimisticToggle,
  restoreSnapshots,
} from "../src/lib/queries.js";
import { mergeAttendanceRecords } from "../src/features/attendance/sessionState.js";

test("client riêng cho từng phiên; mutation không tự gửi lại", () => {
  const admin = createQueryClient();
  const teacher = createQueryClient();
  admin.setQueryData(keys.schedules, [
    { id: 1, class_id: 1 },
    { id: 2, class_id: 2 },
  ]);
  assert.equal(teacher.getQueryData(keys.schedules), undefined);
  assert.equal(teacher.getDefaultOptions().mutations.retry, false);
  admin.clear();
  teacher.clear();
});

test("query key phân biệt tháng, lớp, tìm kiếm và chuẩn hoá id", () => {
  assert.notDeepEqual(keys.payments("2026-12", 1), keys.payments("2026-11", 1));
  assert.notDeepEqual(keys.payments("2026-12", 1), keys.payments("2026-12", 2));
  assert.deepEqual(keys.payments("2026-12", 1), keys.payments("2026-12", "1"));
  assert.deepEqual(keys.attendanceSession(1), keys.attendanceSession("1"));
  assert.notDeepEqual(keys.students("An"), keys.students("Bình"));
  assert.notDeepEqual(keys.students("", 1), keys.students("", 2));
  assert.notDeepEqual(keys.students("", 1), keys.students(""));
  assert.deepEqual(keys.students("", 1), keys.students("", "1"));
  assert.deepEqual(keys.trends("2026-12"), ["reports", "trends", "2026-12"]);
  assert.notDeepEqual(keys.trends("2026-12"), keys.overview("2026-12"));
});

test("thu tiền chỉ invalidation học phí + tổng quan, không tải lại lớp/giáo viên", async () => {
  const client = createQueryClient();
  const payment = keys.payments("2026-12", 1);
  const classes = keys.option("classes");
  const users = keys.option("users");
  const overview = keys.overview("2026-12");
  const trends = keys.trends("2026-12");
  for (const key of [payment, classes, users, overview, trends]) client.setQueryData(key, []);
  await invalidateRelated(client, "payments");
  assert.equal(client.getQueryState(payment).isInvalidated, true);
  assert.equal(client.getQueryState(overview).isInvalidated, true);
  assert.equal(client.getQueryState(trends).isInvalidated, true);
  assert.equal(client.getQueryState(classes).isInvalidated, false);
  assert.equal(client.getQueryState(users).isInvalidated, false);
  client.clear();
});

test("xếp/rút lớp và đổi trạng thái học sinh làm mới cả sĩ số lẫn danh sách từng lớp", async () => {
  const client = createQueryClient();
  const classes = keys.resource("classes");
  const roster = keys.students("", 1);
  try {
    for (const resource of ["enrollments", "students"]) {
      client.setQueryData(classes, [{ id: 1, student_count: 2 }]);
      client.setQueryData(roster, [{ id: 1, status: "ACTIVE" }]);
      await invalidateRelated(client, resource);
      assert.equal(client.getQueryState(classes).isInvalidated, true);
      assert.equal(client.getQueryState(roster).isInvalidated, true);
    }
  } finally {
    client.clear();
  }
});

test("đổi điểm không invalidation danh sách lựa chọn enrollment", () => {
  assert.equal(
    affectedKeys("grades").some((key) => JSON.stringify(key) === JSON.stringify(keys.option("enrollments"))),
    false,
  );
  assert.ok(affectedKeys("enrollments").some((key) => key[0] === "attendance-session"));
});

test("mọi thay đổi ảnh hưởng tới buổi học, sĩ số, chuyên cần hay học phí đều làm mới trang Hôm nay", () => {
  for (const resource of ["students", "enrollments", "classes", "assignment", "schedules", "attendance", "payments"]) {
    assert.ok(
      affectedKeys(resource).some((key) => JSON.stringify(key) === JSON.stringify(keys.today)),
      resource,
    );
  }
});

test("mọi thay đổi của lớp đều làm mới từng phần của trang lớp", async () => {
  assert.deepEqual(keys.classPart(8, "payments", "2026-12"), ["class", "8", "payments", "2026-12"]);
  const client = createQueryClient();
  const detail = keys.classPart(8, "detail");
  for (const resource of ["students", "enrollments", "classes", "assignment", "users", "schedules", "attendance", "grades", "payments"]) {
    client.setQueryData(detail, { id: 8 });
    await invalidateRelated(client, resource);
    assert.equal(client.getQueryState(detail).isInvalidated, true, resource);
  }
  client.clear();
});

test("lịch tuần có khóa riêng theo tuần, lớp, giáo viên và được làm mới bởi mọi thay đổi liên quan", () => {
  assert.deepEqual(keys.week("2026-12-28", 3), ["week", "2026-12-28", "3", ""]);
  assert.deepEqual(keys.week("2026-12-28", "", 7), ["week", "2026-12-28", "", "7"]);
  for (const resource of ["students", "enrollments", "classes", "assignment", "users", "schedules", "attendance"]) {
    assert.ok(affectedKeys(resource).some((key) => key.length === 1 && key[0] === "week"), resource);
  }
});

test("cache lựa chọn mới còn fresh nên fetchQuery không gửi lần hai", async () => {
  const client = createQueryClient();
  let requests = 0;
  const options = {
    queryKey: keys.option("classes"),
    queryFn: async () => {
      requests++;
      return [{ id: 1 }];
    },
    staleTime: 300_000,
  };
  await client.fetchQuery(options);
  await client.fetchQuery(options);
  assert.equal(requests, 1);
  client.clear();
});

test("toggle lạc quan sửa mọi view tìm kiếm; rollback khôi phục snapshot", async () => {
  const client = createQueryClient();
  const row = { id: 1, full_name: "An", status: "ACTIVE" };
  client.setQueryData(keys.students(""), [row]);
  client.setQueryData(keys.students("An"), [row]);
  const snapshots = await optimisticToggle(client, "students", row);
  assert.equal(client.getQueryData(keys.students(""))[0].status, "INACTIVE");
  assert.equal(client.getQueryData(keys.students("An"))[0].status, "INACTIVE");
  restoreSnapshots(client, snapshots);
  assert.equal(client.getQueryData(keys.students(""))[0].status, "ACTIVE");
  assert.equal(client.getQueryData(keys.students("An"))[0].status, "ACTIVE");
  client.clear();
});

test("ghép response điểm danh giữ roster và bản ghi chưa gửi", () => {
  const before = {
    schedule: { id: 1 },
    roster: [
      { enrollment_id: 11, full_name: "An", status: "PRESENT", note: "cũ" },
      { enrollment_id: 12, full_name: "Bình", status: "ABSENT", note: "Ốm" },
    ],
  };
  const merged = mergeAttendanceRecords(before, [{ id: 30, enrollment_id: 11, status: "LATE", note: "mới" }]);
  assert.equal(merged.roster[0].full_name, "An");
  assert.equal(merged.roster[0].attendance_id, 30);
  assert.equal(merged.roster[0].status, "LATE");
  assert.equal(merged.roster[1], before.roster[1]);
  assert.equal(before.roster[0].status, "PRESENT");
});

test("một việc đụng nhiều loại dữ liệu làm mới tất cả, mỗi truy vấn một lần", async () => {
  const client = createQueryClient();
  const invalidated = [];
  client.invalidateQueries = async ({ queryKey }) => invalidated.push(JSON.stringify(queryKey));
  await invalidateRelated(client, "schedules", "attendance");
  for (const key of [keys.schedules, keys.resource("attendance"), ["week"], keys.today]) {
    assert.equal(invalidated.filter((item) => item === JSON.stringify(key)).length, 1, JSON.stringify(key));
  }
});
