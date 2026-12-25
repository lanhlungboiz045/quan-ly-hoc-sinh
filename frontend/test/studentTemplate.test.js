import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { parseClassSheets, parseStudentSheets, sheetMatrix } from "../src/features/resources/excelImport.js";
import { createStudentListFile } from "../src/features/resources/rosterExcel.js";
import {
  createStudentTemplateFile,
  STUDENT_GUIDE_SHEET,
  STUDENT_TEMPLATE_FILENAME,
  STUDENT_TEMPLATE_SHEET,
} from "../src/features/resources/studentTemplate.js";

const read = (file) => XLSX.read(file, { cellStyles: true });
const sheetsOf = (workbook) => workbook.SheetNames.map((name) => ({ name, matrix: sheetMatrix(XLSX, workbook.Sheets[name]) }));
const partOf = (file, path) => new TextDecoder().decode(new Uint8Array(XLSX.CFB.find(XLSX.CFB.read(file, { type: "array" }), path).content));

test("template follows the paper roster and imports nothing while it is empty", () => {
  assert.equal(STUDENT_TEMPLATE_FILENAME, "mau-nhap-hoc-sinh.xlsx");
  const file = createStudentTemplateFile(XLSX, new Date(2026, 9, 1));
  const sheets = sheetsOf(read(file));
  assert.deepEqual(sheets.map((sheet) => sheet.name), [STUDENT_TEMPLATE_SHEET, STUDENT_GUIDE_SHEET]);
  assert.deepEqual(sheets[0].matrix[2], [
    "STT", "Họ và tên", "Tên gọi", "Khối", "Ngày sinh", "Giới tính", "Đang học", "", "Địa chỉ (thôn)", "Họ tên bố/mẹ",
    "Số ĐT liên hệ", "Đăng ký học Toán", "Đăng ký học Văn", "Đăng ký học Anh", "Ghi chú",
  ]);
  assert.deepEqual(sheets[0].matrix[3].slice(6, 8), ["Lớp", "Trường THCS"]);

  const parsed = parseStudentSheets(sheets);
  assert.deepEqual([parsed.totalRows, parsed.warnings.length, parsed.invalidRows.length], [0, 0, 0]);
  assert.deepEqual(parsed.skippedSheets.map((sheet) => sheet.name), [STUDENT_GUIDE_SHEET]);
});

test("template keeps phone zeros and offers choices for gender and grade", () => {
  const xml = partOf(createStudentTemplateFile(XLSX), "/xl/worksheets/sheet1.xml");
  assert.match(xml, /<dataValidation [^>]*sqref="F5:F\d+"[^>]*>.*?<formula1>"Nam,Nữ"<\/formula1>/);
  assert.match(xml, /<formula1>"6,7,8,9"<\/formula1>/);
  assert.match(xml, /<pane [^>]*ySplit="4"/);
  const style = Number(/<c r="K5" s="(\d+)"/.exec(xml)[1]);
  const xfs = partOf(createStudentTemplateFile(XLSX), "/xl/styles.xml").split("<cellXfs")[1].match(/<xf [^>]*>/g);
  assert.match(xfs[style], /numFmtId="49"/);
});

test("every column filled into the template is imported", () => {
  const workbook = read(createStudentTemplateFile(XLSX));
  XLSX.utils.sheet_add_aoa(workbook.Sheets[STUDENT_TEMPLATE_SHEET], [
    [1, "Nguyễn Mẫu An", "An", 8, "10/07/2012", "Nam", "8A1", "THCS Mẫu", "Thôn Đông", "Lý Mẫu", "0912345678", 1, "", 1, "Học muộn"],
    [2, "Trần Mẫu Bình", "", "", "", "", "", "", "", "", 987654321],
  ], { origin: "A5" });
  const { students, warnings } = parseStudentSheets(sheetsOf(workbook), { gradeLevel: 9 });
  assert.equal(warnings.length, 0);
  assert.equal(students.length, 2);
  assert.deepEqual(students[0], {
    source_sheet: STUDENT_TEMPLATE_SHEET,
    full_name: "Nguyễn Mẫu An", call_name: "An", grade_level: 8, grade_from_file: true, date_of_birth: "2012-07-10", gender: "Nam",
    school_class: "8A1", school_name: "THCS Mẫu", address: "Thôn Đông", parent_name: "Lý Mẫu", contact_phone: "0912345678",
    registered_subjects: "Toán, Anh", notes: "Học muộn",
  });
  assert.deepEqual([students[1].grade_level, students[1].grade_from_file, students[1].contact_phone], [9, undefined, "0987654321"]);
});

test("exported student list imports back without losing a field", () => {
  const rows = [
    { id: 1, full_name: "Nguyễn Mẫu An", call_name: "An", grade_level: 8, date_of_birth: "2012-07-10", gender: "Nam", school_class: "8A1", school_name: "THCS Mẫu", address: "Thôn Đông", parent_name: "Lý Mẫu", contact_phone: "0912345678", registered_subjects: "Toán, Lý", notes: "=1+1", status: "ACTIVE", classes: [{ name: "Toán 8" }] },
    { id: 2, full_name: "Trần Mẫu Bình", grade_level: null, status: "INACTIVE", classes: [] },
  ];
  const workbook = read(createStudentListFile(XLSX, rows));
  const [sheet] = sheetsOf(workbook);
  assert.deepEqual(sheet.matrix[4].slice(-2), ["Đang học", "Toán 8"]);
  assert.deepEqual(sheet.matrix[5].slice(-2), ["Đã nghỉ", ""]);
  const { students } = parseStudentSheets([sheet], { gradeLevel: 9 });
  for (const key of ["full_name", "call_name", "grade_level", "date_of_birth", "gender", "school_class", "school_name", "address", "parent_name", "contact_phone", "registered_subjects", "notes"]) {
    assert.equal(students[0][key], rows[0][key], key);
  }
  assert.equal(parseClassSheets([sheet]).classes[0].students.length, 2);
});

test("only splits same-name students when birthday and phone both say they differ", () => {
  const matrix = [
    ["STT", "Họ và tên", "Ngày sinh", "Số ĐT liên hệ"],
    [1, "Lê Mẫu An", "01/02/2012", "0912345678"],
    [2, "Lê Mẫu An", "15/06/2012", "0987654321"],
    [3, "Lê Mẫu An", "", ""],
    [4, "lê mẫu an", "01/02/2012", "0900000123"],
    // Cùng một em: gõ đảo ngày/tháng, hoặc gõ sai ngày nhưng cùng số điện thoại.
    [5, "Lê Mẫu An", "02/01/2012", ""],
    [6, "Lê Mẫu An", "20/02/2012", "0912345678"],
  ];
  const parsed = parseStudentSheets([{ name: "DS", matrix }]);
  assert.deepEqual(parsed.students.map((student) => student.date_of_birth), ["2012-02-01", "2012-06-15"]);
  assert.equal(parsed.duplicates.length, 4);
});
