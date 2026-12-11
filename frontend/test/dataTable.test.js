import assert from "node:assert/strict";
import test from "node:test";
import { pageRows, sortRows } from "../src/components/dataTable.js";

test("sorts numeric values numerically and keeps empty values last", () => {
  assert.deepEqual(sortRows([{ id: 10 }, { id: 2 }], "id", "asc", true).map(({ id }) => id), [2, 10]);
  assert.deepEqual(sortRows([{ name: "" }, { name: "An" }, { name: null }], "name").map(({ name }) => name), ["An", "", null]);
});

test("paginates 50 rows and clamps pages after the list shrinks", () => {
  const rows = Array.from({ length: 51 }, (_, id) => ({ id }));
  assert.equal(pageRows(rows, 1).length, 50);
  assert.equal(pageRows(rows, 2).length, 1);
  assert.equal(pageRows([{ id: 1 }], 99).length, 1);
});
