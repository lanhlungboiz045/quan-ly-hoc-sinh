import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { highlightFromRgb, parseClassSheets, sheetHighlights } from "../src/features/resources/excelImport.js";
import { parseCell, rosterColumns } from "../src/features/resources/rosterColumns.js";
import { createRosterFile } from "../src/features/resources/rosterExcel.js";

const base = { enrollment_status: "ACTIVE", highlight: "", gender: "Nữ", school_class: "9A2", school_name: "THCS Mẫu", address: "Thôn Đông", parent_name: "Lý Thị Mẫu", contact_phone: "0900000123", registered_subjects: "Văn", notes: "" };
const rows = [
  { ...base, full_name: "Hoàng Thị Mẫu Anh", call_name: "Anh", date_of_birth: "2012-10-05", highlight: "YELLOW", notes: "(Nghỉ sau 3 buổi)" },
  { ...base, full_name: "Đỗ Thị Mẫu Chinh", call_name: "", date_of_birth: "2012-03-06", highlight: "GREEN", enrollment_status: "INACTIVE", left_on: "2026-10-26" },
  { ...base, full_name: "Phan Mẫu Bảo", call_name: "Bảo", date_of_birth: "", registered_subjects: "Văn, Toán" },
];

test("exported roster looks like the paper sheet and imports back with colours", () => {
  const file = createRosterFile(XLSX, "VĂN 9 Thôn Đông", rows, new Date(2026, 9, 1));
  const workbook = XLSX.read(file, { cellDates: false, cellStyles: true });
  const [name] = workbook.SheetNames;
  const sheet = workbook.Sheets[name];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
  assert.equal(matrix[0][0], "DANH SÁCH HỌC SINH LỚP VĂN 9 Thôn Đông");
  assert.equal(matrix[1][0], "NĂM HỌC 2026 – 2027");
  assert.deepEqual(matrix[3].slice(5, 7), ["Lớp", "Trường THCS"]);

  const { classes } = parseClassSheets([{ name, matrix, highlights: sheetHighlights(XLSX, sheet) }]);
  assert.equal(classes[0].suggestedName, "VĂN 9 Thôn Đông");
  assert.equal(classes[0].gradeLevel, 9);
  const [anh, chinh, bao] = classes[0].students;
  assert.deepEqual([anh.highlight, chinh.highlight, bao.highlight], ["YELLOW", "GREEN", undefined]);
  for (const key of ["full_name", "call_name", "date_of_birth", "gender", "school_class", "school_name", "address", "parent_name", "contact_phone", "registered_subjects", "notes"]) {
    assert.equal(anh[key], rows[0][key], key);
  }
  assert.equal(chinh.call_name, "Chinh");
  assert.equal(chinh.notes, "Nghỉ từ 26/10/2026");
  assert.equal(bao.registered_subjects, "Văn, Toán");
});

test("maps Excel fills to row marks and ignores pale or unrelated colours", () => {
  assert.equal(highlightFromRgb("FFFF00"), "YELLOW");
  assert.equal(highlightFromRgb("FF92D050"), "GREEN");
  for (const rgb of ["FFFFFF", "D9E1F2", "4472C4", "FF0000", "000000", undefined]) assert.equal(highlightFromRgb(rgb), "", rgb);
});

test("cell input accepts the formats people type in Excel", () => {
  const column = (key) => rosterColumns.find((item) => item.key === key);
  assert.deepEqual(parseCell(column("date_of_birth"), "5/10/2012"), { value: "2012-10-05" });
  assert.deepEqual(parseCell(column("date_of_birth"), ""), { value: "" });
  assert.match(parseCell(column("date_of_birth"), "31/2/2012").error, /Ngày sinh/);
  assert.deepEqual(parseCell(column("contact_phone"), "912 345 678"), { value: "0912345678" });
  assert.match(parseCell(column("full_name"), "  ").error, /bắt buộc/);
  assert.match(parseCell(column("contact_phone"), "0901").error, /Điện thoại/);
});
