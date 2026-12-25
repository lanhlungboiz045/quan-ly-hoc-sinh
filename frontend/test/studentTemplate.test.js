import assert from "node:assert/strict";
import { test } from "node:test";
import XLSX from "xlsx";
import { parseStudentSheets } from "../src/features/resources/excelImport.js";
import {
  createStudentTemplateWorkbook,
  STUDENT_GUIDE_SHEET,
  STUDENT_TEMPLATE_FILENAME,
  STUDENT_TEMPLATE_HEADERS,
  STUDENT_TEMPLATE_SHEET,
} from "../src/features/resources/studentTemplate.js";

function readSheets(workbook) {
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const parsed = XLSX.read(buffer, { type: "buffer", cellDates: false });
  return parsed.SheetNames.map((name) => ({
    name,
    matrix: XLSX.utils.sheet_to_json(parsed.Sheets[name], { header: 1, defval: "", raw: true }),
  }));
}

test("downloaded template has the expected file name, sheets and importable headers", () => {
  assert.equal(STUDENT_TEMPLATE_FILENAME, "mau-nhap-hoc-sinh.xlsx");

  const workbook = createStudentTemplateWorkbook(XLSX);
  assert.deepEqual(workbook.SheetNames, [STUDENT_TEMPLATE_SHEET, STUDENT_GUIDE_SHEET]);

  const sheets = readSheets(workbook);
  assert.deepEqual(sheets[0].matrix[0], STUDENT_TEMPLATE_HEADERS);
  assert.equal(sheets[0].matrix.length, 1);
  assert.ok(sheets[1].matrix.length > 5);

  const parsed = parseStudentSheets(sheets, { gradeLevel: 9 });
  assert.equal(parsed.students.length, 0);
  assert.equal(parsed.totalRows, 0);
  assert.equal(parsed.invalidRows.length, 0);
  assert.deepEqual(parsed.skippedSheets.map((sheet) => sheet.name), [STUDENT_GUIDE_SHEET]);
  assert.match(parsed.skippedSheets[0].reason, /hướng dẫn/i);
});

test("students filled into the downloaded template import cleanly", () => {
  const workbook = createStudentTemplateWorkbook(XLSX);
  XLSX.utils.sheet_add_aoa(
    workbook.Sheets[STUDENT_TEMPLATE_SHEET],
    [
      [1, "Nguyễn Văn An", "10/07/2012", "0900000103", "Thôn Mẫu Đông", "Lớp 9A"],
      [2, "Trần Bình", "", 987654321, "", ""],
    ],
    { origin: "A2" },
  );

  const parsed = parseStudentSheets(readSheets(workbook), { gradeLevel: 8 });
  assert.equal(parsed.invalidRows.length, 0);
  assert.deepEqual(
    parsed.students.map((student) => ({
      full_name: student.full_name,
      grade_level: student.grade_level,
      date_of_birth: student.date_of_birth,
      contact_phone: student.contact_phone,
      address: student.address,
      notes: student.notes,
    })),
    [
      {
        full_name: "Nguyễn Văn An",
        grade_level: 8,
        date_of_birth: "2012-07-10",
        contact_phone: "0900000103",
        address: "Thôn Mẫu Đông",
        notes: "Lớp 9A",
      },
      {
        full_name: "Trần Bình",
        grade_level: 8,
        date_of_birth: "",
        contact_phone: "0987654321",
        address: "",
        notes: "",
      },
    ],
  );
  assert.deepEqual(parsed.sheetsUsed, [STUDENT_TEMPLATE_SHEET]);
});
