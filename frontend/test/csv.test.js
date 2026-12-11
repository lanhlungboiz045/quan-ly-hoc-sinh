import assert from "node:assert/strict";
import { test } from "node:test";
import { toCsv } from "../src/lib/csv.js";

test("serializes Vietnamese CSV with safe spreadsheet cells", () => {
  const csv = toCsv(["Họ tên", "Ghi chú"], [["Đoàn Khánh Dương", "Có dấu, \"ngoặc kép\"\nvà dòng mới"], ["=SUM(A1:A2)", "@nguy hiểm"]]);
  assert.ok(csv.startsWith("﻿Họ tên,Ghi chú\r\n"));
  assert.match(csv, /"Có dấu, ""ngoặc kép""\nvà dòng mới"/);
  assert.match(csv, /'=SUM\(A1:A2\),'@nguy hiểm/);
});
