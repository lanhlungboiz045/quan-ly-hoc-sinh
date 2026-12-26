import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHash, parseQuery, paramsFromLocation, toPath, viewFromLocation } from "../src/lib/hashRoute.js";
import { adminNav, allowedView, classTabs, homePath, navView, teacherNav } from "../src/lib/nav.js";

test("parseHash đọc màn hình từ hash thô của trình duyệt", () => {
  assert.equal(parseHash("#/attendance?session=5"), "attendance");
  assert.equal(parseHash("#/payments"), "payments");
  assert.equal(parseHash("#/"), "");
  assert.equal(parseHash(""), "");
});

test("parseQuery bỏ dấu ? và tách tham số", () => {
  assert.deepEqual(parseQuery("?month=2026-12&class=2"), { month: "2026-12", class: "2" });
  assert.deepEqual(parseQuery(""), {});
  assert.deepEqual(parseQuery("?session=7"), { session: "7" });
});

test("toPath bỏ tham số rỗng và giữ thứ tự", () => {
  assert.equal(toPath("students", {}), "/students");
  assert.equal(toPath("payments", { month: "2026-12", class: "" }), "/payments?month=2026-12");
  assert.equal(toPath("payments", { month: "2026-12", class: 2 }), "/payments?month=2026-12&class=2");
});

// Với hash router, react-router đưa path vào location.pathname và query vào location.search —
// đọc location.hash sẽ ra rỗng và làm màn con không bao giờ được render.
test("view lấy từ pathname của router, không phải từ hash thô", () => {
  assert.equal(viewFromLocation({ pathname: "/attendance", search: "", hash: "" }), "attendance");
  assert.equal(viewFromLocation({ pathname: "/payments", search: "?class=2", hash: "" }), "payments");
  assert.equal(viewFromLocation({ pathname: "/", search: "", hash: "" }), "today");
  assert.equal(viewFromLocation({ pathname: "/students", search: "", hash: "#/students" }), "students");
});

test("params lấy từ search của router", () => {
  assert.deepEqual(paramsFromLocation({ pathname: "/payments", search: "?month=2026-12&class=2" }), { month: "2026-12", class: "2" });
  assert.deepEqual(paramsFromLocation({ pathname: "/payments", search: "" }), {});
});

test("phân quyền theo vai trò quyết định trang mặc định", () => {
  assert.equal(homePath("ADMIN"), "/today");
  assert.equal(homePath("TEACHER"), "/today");
  assert.equal(allowedView("ADMIN", "payments"), true);
  assert.equal(allowedView("TEACHER", "payments"), false);
  assert.equal(allowedView("ADMIN", "attendance"), true);
  assert.equal(allowedView("TEACHER", "attendance"), true);
  assert.equal(allowedView("TEACHER", "classes"), true);
  assert.equal(allowedView("TEACHER", "khong-co"), false);
});

test("thanh bên bắt đầu bằng Hôm nay; màn điểm danh thuộc mục Hôm nay", () => {
  assert.deepEqual(
    adminNav.map(([id]) => id),
    ["today", "schedules", "classes", "students", "payments", "users", "overview"],
  );
  assert.deepEqual(
    teacherNav.map(([id]) => id),
    ["today", "schedules", "classes", "students"],
  );
  assert.equal(navView("attendance"), "today");
  assert.equal(navView("payments"), "payments");
  // Trang Điểm cũ đã bỏ: đường dẫn cũ được phép mở để chuyển tới danh sách lớp.
  assert.equal(navView("grades"), "classes");
});

test("trang lớp mở đầu bằng thẻ Học sinh cho cả hai vai trò", () => {
  const names = (role) => classTabs(role).map(([segment, name]) => `${segment}:${name}`);
  assert.deepEqual(names("TEACHER"), [":Học sinh", "attendance:Chuyên cần", "grades:Điểm", "schedule:Lịch học"]);
  // Thẻ Học phí chỉ dành cho quản trị viên.
  assert.deepEqual(names("ADMIN"), [":Học sinh", "attendance:Chuyên cần", "grades:Điểm", "payments:Học phí", "schedule:Lịch học"]);
});
