import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";
import {
  excelSerialToIso,
  normalizePhone,
  parseClassSheets,
  parseDateCell,
  parseStudentSheets,
  sheetMatrix,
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
    "Lê Lỗi",
    "Phan Thị Mẫu Anh",
  ]);
  assert.deepEqual(parsed.sheetsUsed, ["DS ĐK", "Lớp phụ"]);
  assert.deepEqual(
    parsed.skippedSheets.map((sheet) => sheet.name),
    [" ĐD Toán A1", "Trang bìa"],
  );
  assert.equal(parsed.duplicates.length, 1);
  assert.deepEqual(parsed.duplicates[0], { full_name: "Nguyễn Văn An", sheet: "Lớp phụ", firstSheet: "DS ĐK" });
  // Ô ngày sinh hỏng: vẫn nhập học sinh, để trống ô đó và báo lại.
  assert.equal(parsed.invalidRows.length, 0);
  assert.equal(parsed.warnings.length, 1);
  assert.equal(parsed.warnings[0].full_name, "Lê Lỗi");
  assert.equal(parsed.warnings[0].rowNumber, 7);
  assert.equal(parsed.totalRows, 5);

  const [an, binh, , lan] = parsed.students;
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

test("parses class roster sheets with class name, grade and extended profile fields", () => {
  const sheets = [
    {
      name: "DS ĐK",
      matrix: [
        ["DANH SÁCH HỌC SINH ĐĂNG KÝ HỌC ÔN LỚP 8 LÊN LỚP 9"],
        ["STT", "Họ và tên", "Ngày sinh", "Giới tính", "Đang học", "", "Địa chỉ", "Họ tên bố/mẹ", "Số ĐT liên hệ", "Đăng ký học môn", "", "Ghi chú"],
        ["", "", "", "", "Lớp", "Trường", "", "", "", "Toán", "Văn", ""],
        [1, "Nguyễn Văn Mẫu An", "20/01/2012", "Nam", "8B", "Tân Mẫu", "Thôn Mẫu Đông", "Bùi Thị Mẫu Một", "0900000101", 1, 1, ""],
      ],
    },
    {
      name: "Lớp Toán 9A3",
      matrix: [
        ["DANH SÁCH HỌC SINH ĐK HỌC ÔN NĂM HỌC 2026-2027"],
        ["LỚP TOÁN 9A3"],
        ["STT", "Họ và tên", "", "Ngày sinh", "Giới tính", "Đang học", "", "Địa chỉ", "Họ tên bố/mẹ", "Số ĐT liên hệ", "Đăng ký học Toán", "", "Ghi chú"],
        ["", "", "", "", "", "Lớp", "Trường THCS", "", "", "", "", "", ""],
        [1, "Phan Thị Mẫu Anh", "Anh", 41071, "Nữ", "9A2", "Bình Mẫu - CH", "Thôn Mẫu Bắc", "Phan Văn Mẫu Ba", "0900000102", 1, "", ""],
        [2, "Nguyễn Văn Mẫu An", "", "20/01/2012", "Nam", "8B", "Tân Mẫu", "Thôn Mẫu Đông", "Bùi Thị Mẫu Một", "0900000101", 1, "", "Ghi chú"],
        [3, "Phan Thị Mẫu Anh", "", "", "", "", "", "", "", "", "", "", ""],
        [4, "Lê Lỗi", "", "31/02/2012", "", "", "", "", "", "", "", "", ""],
        [5, "Tổng cộng", "", "", "", "", "", "", "", "", "", "", ""],
      ],
    },
    {
      name: "Văn 9A2 XT",
      matrix: [
        ["DANH SÁCH HỌC SINH LỚP VĂN 9 Tân Mẫu"],
        ["STT", "Họ và tên", "Ngày sinh", "Giới tính", "Đang học", "", "Địa chỉ", "Họ tên bố/mẹ", "Số ĐT liên hệ", "Đăng ký học Văn", "Ghi chú"],
        ["", "", "", "", "Lớp", "Trường THCS", "", "", "", "", ""],
        [1, "Lê Thị Mẫu Anh", "05/10/2012", "Nữ", "9A2", "Bình Mẫu - CH", "Tân Mẫu", "Nguyễn Thị Mẫu Hai", "0900000104", 1, "(Nghỉ sau 3 buổi)"],
      ],
    },
    {
      name: " ĐD Toán A3",
      matrix: [
        ["STT", "Họ và tên", "Buổi 21", "Buổi 22"],
        [1, "Phan Thị Mẫu Anh", "", ""],
      ],
    },
    { name: "Bìa", matrix: [["CƠ SỞ DẠY THÊM"]] },
  ];

  const parsed = parseClassSheets(sheets);
  assert.deepEqual(
    parsed.classes.map((item) => [item.sheet, item.suggestedName, item.gradeLevel, item.students.length]),
    [
      ["Lớp Toán 9A3", "Toán 9A3", 9, 3],
      ["Văn 9A2 XT", "Văn 9A2 XT", 9, 1],
    ],
  );
  assert.deepEqual(
    parsed.skippedSheets.map((item) => item.name),
    ["DS ĐK", " ĐD Toán A3", "Bìa"],
  );
  assert.match(parsed.skippedSheets[0].reason, /tổng hợp đăng ký/i);
  assert.match(parsed.skippedSheets[1].reason, /điểm danh/i);

  const [toan, van] = parsed.classes;
  assert.deepEqual(toan.duplicates, [
    { full_name: "Phan Thị Mẫu Anh", sheet: "Lớp Toán 9A3", firstSheet: "Lớp Toán 9A3", firstRowNumber: 5, rowNumber: 7 },
  ]);
  assert.equal(toan.invalidRows.length, 0);
  assert.equal(toan.warnings.length, 1);
  assert.equal(toan.warnings[0].full_name, "Lê Lỗi");
  assert.equal(toan.warnings[0].rowNumber, 8);
  assert.equal(toan.totalRows, 4);
  assert.deepEqual(
    {
      full_name: toan.students[0].full_name,
      call_name: toan.students[0].call_name,
      gender: toan.students[0].gender,
      date_of_birth: toan.students[0].date_of_birth,
      school_class: toan.students[0].school_class,
      school_name: toan.students[0].school_name,
      parent_name: toan.students[0].parent_name,
      contact_phone: toan.students[0].contact_phone,
      registered_subjects: toan.students[0].registered_subjects,
      grade_level: toan.students[0].grade_level,
    },
    {
      full_name: "Phan Thị Mẫu Anh",
      call_name: "Anh",
      gender: "Nữ",
      date_of_birth: "2012-06-11",
      school_class: "9A2",
      school_name: "Bình Mẫu - CH",
      parent_name: "Phan Văn Mẫu Ba",
      contact_phone: "0900000102",
      registered_subjects: "Toán",
      grade_level: 9,
    },
  );
  assert.equal(toan.students[1].date_of_birth, "2012-01-20");
  assert.equal(toan.students[1].notes, "Ghi chú");
  assert.equal(van.students[0].registered_subjects, "Văn");
  assert.equal(van.students[0].notes, "(Nghỉ sau 3 buổi)");
});

test("classifies the real workbook into seven class rosters and skips attendance and registration sheets", { skip: !existsSync(sampleFile) }, () => {
  const workbook = XLSX.read(readFileSync(sampleFile), { cellDates: false });
  const sheets = workbook.SheetNames.map((name) => ({
    name,
    matrix: XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: "", raw: true }),
  }));
  const parsed = parseClassSheets(sheets);

  assert.deepEqual(parsed.classes.map((item) => item.suggestedName), [
    "Toán 9XT",
    "Toán 9GS",
    "Toán 9A1",
    "Toán 9A2",
    "Toán 9A3",
    "Văn 9A2 XT",
    "Văn 9A1 GS",
  ]);
  assert.ok(parsed.classes.every((item) => item.gradeLevel === 9));
  assert.ok(parsed.classes.every((item) => item.students.length > 30));
  assert.deepEqual(parsed.skippedSheets.map((item) => item.name), [
    "DS ĐK ",
    " ĐD Toán A1",
    " ĐD Toán A2",
    " ĐD Toán A3",
    "ĐD VĂN A1 (GS)",
    "ĐD VĂN 9A2 (XT)",
  ]);
  const toanA3 = parsed.classes.find((item) => item.sheet === "Lớp Toán 9A3");
  assert.equal(toanA3.duplicates.length, 0);
  assert.equal(toanA3.invalidRows.length, 0);
  assert.ok(toanA3.students.some((student) => student.call_name === "Anh"));
  // Không ghi dữ liệu thật vào đây: chỉ cần có học sinh được đọc đủ mọi cột.
  const fields = ["call_name", "gender", "date_of_birth", "school_class", "school_name", "parent_name", "contact_phone", "registered_subjects"];
  assert.ok(toanA3.students.some((student) => fields.every((field) => student[field])));
});

test("import blanks wrong optional cells with a warning and skips rows without a usable name", () => {
  const matrix = [
    ["STT", "Họ và tên", "Ngày sinh", "Giới tính", "Số ĐT liên hệ"],
    [1, "Lê Mẫu An", "Invalid Date", "Invalid Date", "03512345678"],
    [2, "12345", "", "", ""],
  ];
  const { classes: [result] } = parseClassSheets([{ name: "Văn 9", matrix }]);
  assert.equal(result.students.length, 1);
  const [student] = result.students;
  assert.deepEqual([student.date_of_birth, student.gender, student.contact_phone], ["", "", ""]);
  assert.equal(result.warnings.length, 3);
  assert.ok(result.warnings.some((item) => item.reason.includes("03512345678")));
  assert.equal(result.invalidRows.length, 1);
  assert.equal(result.invalidRows[0].rowNumber, 3);
});

test("reading colours keeps date cells as serials and blank date cells blank", () => {
  const sheet = XLSX.utils.aoa_to_sheet([["Họ và tên", "Ngày sinh"], ["Lê Mẫu An", 41071], ["Trần Mẫu Bình", ""]]);
  sheet.B2.z = "dd/mm/yyyy";
  sheet.B3 = { t: "z", z: "dd/mm/yyyy" };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Văn 9");
  const file = XLSX.write(workbook, { type: "array", bookType: "xlsx", cellStyles: true, sheetStubs: true });
  const read = XLSX.read(file, { cellStyles: true }).Sheets["Văn 9"];
  const matrix = sheetMatrix(XLSX, read);
  assert.deepEqual(matrix.slice(1), [["Lê Mẫu An", 41071], ["Trần Mẫu Bình", ""]]);
});
