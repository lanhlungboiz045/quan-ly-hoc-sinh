import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { getToday } from "../src/lib/clock.js";
import { attendanceExport, gradesExport, paymentsExport } from "../src/lib/exportConfig.js";
import { createTableFile } from "../src/lib/excelFile.js";

function table(config, rows) {
  const workbook = XLSX.read(createTableFile(XLSX, config, rows), { cellNF: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return { sheet, text: XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false }) };
}

test("payments export keeps money and dates as real Excel values", () => {
  const row = { full_name: "Lê Mẫu", class_name: "Toán 8", billing_month: "2026-12", due_amount_vnd: 750000, paid_amount_vnd: 200000, status: "PARTIAL", paid_at: "2026-12-06", note: "=SUM(A1:A2)" };
  const { sheet, text } = table(paymentsExport("2026-12"), [row, { ...row, paid_at: null, paid_amount_vnd: 0, note: "" }]);
  assert.match(text[0][0], /HỌC PHÍ THÁNG 12\/2026/);
  assert.deepEqual(text[1], ["STT", "Học sinh", "Lớp", "Tháng", "Đến hạn", "Đã thu", "Còn nợ", "Tình trạng", "Ngày thu", "Ghi chú"]);
  assert.deepEqual([sheet.E3.t, sheet.E3.v, sheet.G3.v], ["n", 750000, 550000]);
  assert.equal(sheet.I3.t, "n");
  assert.equal(text[2][8], "6/12/2026");
  assert.deepEqual([sheet.J3.t, sheet.J3.f, sheet.J3.v], ["s", undefined, "=SUM(A1:A2)"]);
  assert.equal(text[3][8], "");
  // Dòng tổng dùng công thức để vẫn đúng khi sửa số trong Excel.
  assert.deepEqual([sheet.E5.f, sheet.E5.v, sheet.G5.v], ["SUM(E3:E4)", 1500000, 1300000]);
});

test("only a single class's payments export carries the class name", () => {
  const named = paymentsExport("2026-12", "Toán 8");
  assert.deepEqual([named.filename, named.title], ["hoc-phi-Toán 8-2026-12.xlsx", "HỌC PHÍ LỚP Toán 8, THÁNG 12/2026"]);
  const all = paymentsExport("2026-12");
  assert.deepEqual([all.filename, all.title], ["hoc-phi-2026-12.xlsx", "HỌC PHÍ THÁNG 12/2026"]);
});

test("a class's grades export is named after the class", () => {
  assert.equal(gradesExport("Toán 8").filename, `diem-Toán 8-${getToday()}.xlsx`);
});

test("grades and attendance exports use readable Vietnamese values", () => {
  const grades = table(gradesExport("Toán 8"), [{ full_name: "Lê Mẫu", class_name: "Toán 8", title: "Bài 1", score: 8.5, max_score: 10, assessed_at: "2026-12-06", note: "" }]);
  assert.equal(grades.sheet.E3.v, 8.5);
  assert.equal(grades.text[2][6], "6/12/2026");
  const schedule = { class_name: "Toán 8", starts_at: "2026-12-06T19:00:00" };
  const attendance = table(attendanceExport(schedule), [{ full_name: "Lê Mẫu", status: "EXCUSED", note: "Ốm" }, { full_name: "Trần Mẫu", status: "" }]);
  assert.match(attendance.text[0][0], /TOÁN 8.*06\/12\/2026/i);
  assert.deepEqual(attendance.text[2], ["1", "Lê Mẫu", "Có phép", "Ốm"]);
});
