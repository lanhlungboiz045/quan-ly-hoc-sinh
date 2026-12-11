import assert from "node:assert/strict";
import { test } from "node:test";
import { optionLabel, show } from "../src/lib/format.js";
import { schemas } from "../src/lib/schema.js";

test("optionLabel shows class and date for schedule options", () => {
  const label = optionLabel({
    id: 4,
    class_id: 1,
    class_name: "Toán 9A",
    starts_at: "2026-12-10T19:00:00",
    ends_at: "2026-12-10T20:30:00",
  });
  assert.match(label, /^Toán 9A · /);
  assert.match(label, /19:00/);
});

test("optionLabel joins student and class names", () => {
  assert.equal(optionLabel({ id: 2, full_name: "Nguyễn Văn A", class_name: "Toán 9A" }), "Nguyễn Văn A · Toán 9A");
  assert.equal(optionLabel({ id: 3, full_name: "Nguyễn Văn A" }), "Nguyễn Văn A");
  assert.equal(optionLabel({ id: 7, name: "Văn 9A" }), "Văn 9A");
});

test("class table exposes student counts, including zero instead of a blank dash", () => {
  assert.ok(schemas.classes.cols.some(([key, label]) => key === "student_count" && label === "Số học sinh"));
  assert.equal(show({ student_count: 0 }, "student_count"), 0);
  assert.equal(show({ student_count: 12 }, "student_count"), 12);
  assert.equal(show({}, "student_count"), "—");
});
