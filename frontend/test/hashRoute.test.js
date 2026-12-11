import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHash, parseQuery, paramsFromLocation, toPath, viewFromLocation } from "../src/lib/hashRoute.js";
import { allowedView, homePath } from "../src/lib/nav.js";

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
  assert.equal(viewFromLocation({ pathname: "/", search: "", hash: "" }), "overview");
  assert.equal(viewFromLocation({ pathname: "/students", search: "", hash: "#/students" }), "students");
});

test("params lấy từ search của router", () => {
  assert.deepEqual(paramsFromLocation({ pathname: "/payments", search: "?month=2026-12&class=2" }), { month: "2026-12", class: "2" });
  assert.deepEqual(paramsFromLocation({ pathname: "/payments", search: "" }), {});
});

test("phân quyền theo vai trò quyết định trang mặc định", () => {
  assert.equal(homePath("ADMIN"), "/overview");
  assert.equal(homePath("TEACHER"), "/students");
  assert.equal(allowedView("ADMIN", "payments"), true);
  assert.equal(allowedView("TEACHER", "payments"), false);
  assert.equal(allowedView("TEACHER", "attendance"), true);
});
