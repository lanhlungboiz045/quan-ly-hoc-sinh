import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabase } from "../db.js";

test("creates students schema", () => {
  const db = createDatabase(":memory:");
  const columns = db.prepare("PRAGMA table_info(students)").all().map((column) => column.name);

  assert.deepEqual(columns, [
    "id",
    "full_name",
    "date_of_birth",
    "parent_phone",
    "address",
    "notes",
    "created_at",
  ]);

  db.close();
});
