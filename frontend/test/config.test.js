import assert from "node:assert/strict";
import { test } from "node:test";
import { show } from "../src/lib/format.js";
import { schemas } from "../src/lib/schema.js";

test("class table exposes student counts, including zero instead of a blank dash", () => {
  assert.ok(schemas.classes.cols.some(([key, label]) => key === "student_count" && label === "Số học sinh"));
  assert.equal(show({ student_count: 0 }, "student_count"), 0);
  assert.equal(show({ student_count: 12 }, "student_count"), 12);
  assert.equal(show({}, "student_count"), "—");
});
