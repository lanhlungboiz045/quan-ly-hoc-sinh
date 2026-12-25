import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";
import {
  excelSerialToIso,
  normalizePhone,
  parseDateCell,
  parseStudentSheets,
  studentNameKey,
} from "../src/features/resources/excelImport.js";

test("converts Excel date serials to calendar dates without timezone drift", () => {
  assert.equal(excelSerialToIso(41100), "2012-07-10");
  assert.equal(excelSerialToIso(41068), "2012-06-08");
  assert.equal(excelSerialToIso(1), "1900-01-01");
  assert.equal(excelSerialToIso(59), "1900-02-28");
  assert.equal(excelSerialToIso(61), "1900-03-01");
  assert.equal(excelSerialToIso(41100.75), "2012-07-10");
  assert.equal(excelSerialToIso(0), null);
});

test("parses date cells in common formats and rejects impossible dates", () => {
  assert.equal(parseDateCell(""), "");
  assert.equal(parseDateCell(null), "");
  assert.equal(parseDateCell("20/01/2012"), "2012-01-20");
  assert.equal(parseDateCell("29/06/2012"), "2012-06-29");
  assert.equal(parseDateCell("5-3-2012"), "2012-03-05");
  assert.equal(parseDateCell("2012-07-10"), "2012-07-10");
  assert.equal(parseDateCell(41100), "2012-07-10");
  assert.equal(parseDateCell("31/02/2012"), null);
  assert.equal(parseDateCell("không rõ"), null);
});

test("normalizes phone numbers that lost their leading zero", () => {
  assert.equal(normalizePhone(900000103), "0900000103");
  assert.equal(normalizePhone("0987 654 321"), "0987654321");
  assert.equal(normalizePhone("0912.345.678"), "0912345678");
  assert.equal(normalizePhone("03900000106"), "03900000106");
  assert.equal(normalizePhone(""), "");
});

test("reads student sheets, skips attendance sheets, dedupes names and reports bad rows", () => {
  const sheets = [
    {
      name: "DS ĐK",
      matrix: [
        ["DANH SÁCH HỌC SINH ĐĂNG KÝ"],
        ["STT", "Họ và tên", "Ngày sinh", "Số ĐT liên hệ", "Địa chỉ", "Ghi chú"],
        ["", "", "", "", "", ""],
        [1, "Nguyễn  Văn  An ", 41100, 900000103, "Thôn Mẫu Đông", "Ghi chú A"],
        [2, "Trần Bình", "20/01/2012", "0987 654 321", "Thôn Mẫu Nam", ""],
        [3, "Tổng cộng", "", "", "", ""],
        [4, "Lê Lỗi", "31/02/2012", "", "", ""],
      ],
    },
    {
      name: "Lớp phụ",
      matrix: [
        ["STT", "Họ và tên", "Ngày sinh", "Số ĐT liên hệ", "Địa chỉ", "Ghi chú"],
        [1, "Nguyễn Văn An", "10/07/2012", "0900000103", "Thôn Mẫu Đông", ""],
        [2, "Phan Thị Mẫu Anh", "", "", "Thôn Mẫu Đoài", ""],
      ],
    },
    {
      name: " ĐD Toán A1",
      matrix: [
        ["STT", "Họ và tên", "Buổi 21", "Buổi 22"],
        [1, "Nguyễn Văn An", "", ""],
      ],
    },
    { name: "Trang bìa", matrix: [["CƠ SỞ DẠY THÊM"], ["Năm học 2026-2027"]] },
  ];

  const parsed = parseStudentSheets(sheets, { gradeLevel: 8 });

  assert.deepEqual(parsed.students.map((student) => student.full_name), [
    "Nguyễn Văn An",
    "Trần Bình",
    "Phan Thị Mẫu Anh",
  ]);
  assert.deepEqual(parsed.sheetsUsed, ["DS ĐK", "Lớp phụ"]);
  assert.deepEqual(
    parsed.skippedSheets.map((sheet) => sheet.name),
    [" ĐD Toán A1", "Trang bìa"],
  );
  assert.equal(parsed.duplicates.length, 1);
  assert.deepEqual(parsed.duplicates[0], { full_name: "Nguyễn Văn An", sheet: "Lớp phụ", firstSheet: "DS ĐK" });
  assert.equal(parsed.invalidRows.length, 1);
  assert.equal(parsed.invalidRows[0].full_name, "Lê Lỗi");
  assert.equal(parsed.invalidRows[0].rowNumber, 7);
  assert.equal(parsed.totalRows, 5);

  const [an, binh, lan] = parsed.students;
  assert.deepEqual(
    {
      full_name: an.full_name,
      grade_level: an.grade_level,
      date_of_birth: an.date_of_birth,
      contact_phone: an.contact_phone,
      address: an.address,
      notes: an.notes,
    },
    {
      full_name: "Nguyễn Văn An",
      grade_level: 8,
      date_of_birth: "2012-07-10",
      contact_phone: "0900000103",
      address: "Thôn Mẫu Đông",
      notes: "Ghi chú A",
    },
  );
  assert.equal(binh.date_of_birth, "2012-01-20");
  assert.equal(binh.contact_phone, "0987654321");
  assert.equal(lan.date_of_birth, "");
  assert.equal(studentNameKey("  Nguyễn   Văn  An "), studentNameKey("nguyễn văn an"));
});

const sampleFile = fileURLToPath(new URL("../../Lớp 9 (Năm học 2026-2027).xlsx", import.meta.url));

test("imports the real class workbook as 146 unique students", { skip: !existsSync(sampleFile) }, () => {
  const workbook = XLSX.read(readFileSync(sampleFile), { cellDates: false });
  const sheets = workbook.SheetNames.map((name) => ({
    name,
    matrix: XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: "", raw: true }),
  }));
  const parsed = parseStudentSheets(sheets, { gradeLevel: 9 });

  assert.equal(parsed.students.length, 146);
  assert.equal(parsed.invalidRows.length, 0);
  assert.equal(parsed.totalRows, 309);
  assert.equal(parsed.skippedSheets.length, 5);
  assert.ok(parsed.skippedSheets.every((sheet) => /điểm danh/.test(sheet.reason)));
  assert.equal(new Set(parsed.students.map((student) => studentNameKey(student.full_name))).size, 146);
  assert.ok(parsed.students.every((student) => student.grade_level === 9));
  assert.ok(parsed.students.every((student) => student.date_of_birth === "" || /^\d{4}-\d{2}-\d{2}$/.test(student.date_of_birth)));

  // Không ghi dữ liệu thật vào đây: chỉ kiểm tra định dạng chung, kể cả số 0 đầu được khôi phục.
  assert.ok(parsed.students.filter((student) => /^0\d{9}$/.test(student.contact_phone)).length > 100);
});
