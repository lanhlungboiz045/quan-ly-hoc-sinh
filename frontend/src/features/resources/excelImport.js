const pad = (value) => String(value).padStart(2, "0");

const NAME_HEADER = "họ và tên";
const TOTAL_ROW = /^tổng/i;
const ATTENDANCE_HEADER = /^buổi(\s|\d|$)/;
const ATTENDANCE_SHEET = /^(đd|dd)\b/i;
const GUIDE_SHEET = /^(hướng dẫn|huong dan|guide|instructions?)\b/i;

export function cleanText(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim();
}

function normalize(value) {
  return cleanText(value).normalize("NFC").toLocaleLowerCase("vi");
}

export function studentNameKey(name) {
  return normalize(name);
}

function isoFromParts(year, month, day) {
  if (!Number.isInteger(year) || year < 1900 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

// Ô ngày của Excel là số thứ tự ngày kể từ 1900 (serial 60 là 29/02/1900 không có thật).
export function excelSerialToIso(serial) {
  const days = Math.floor(serial);
  if (!Number.isFinite(days) || days < 1 || days > 2958465) return null;
  const epoch = days >= 61 ? Date.UTC(1899, 11, 30) : Date.UTC(1899, 11, 31);
  const date = new Date(epoch + days * 86400000);
  return isoFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

// Trả về "" nếu ô trống, null nếu không đọc được, còn lại là chuỗi YYYY-MM-DD.
export function parseDateCell(value) {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.valueOf())) return null;
    return isoFromParts(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  if (typeof value === "number") return excelSerialToIso(value);
  const text = cleanText(value);
  if (!text) return "";
  const dmy = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) return isoFromParts(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  const ymd = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (ymd) return isoFromParts(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  return null;
}

export function normalizePhone(value) {
  if (value === null || value === undefined) return "";
  const text = (typeof value === "number" ? String(Math.trunc(value)) : cleanText(value)).replace(/[\s.()-]/g, "");
  // Ô số của Excel cắt mất số 0 đầu của số di động 10 chữ số.
  return /^[35789]\d{8}$/.test(text) ? `0${text}` : text;
}

function isAttendanceSheet(headers, sheetName) {
  return headers.some((header) => ATTENDANCE_HEADER.test(header)) || ATTENDANCE_SHEET.test(cleanText(sheetName));
}

/**
 * Đọc danh sách học sinh từ các sheet của một workbook Excel.
 * sheets: [{ name, matrix }] — matrix là mảng dòng (sheet_to_json với header: 1, raw: true).
 */
export function parseStudentSheets(sheets, { gradeLevel = 9 } = {}) {
  const students = [];
  const seen = new Map();
  const duplicates = [];
  const invalidRows = [];
  const sheetsUsed = [];
  const skippedSheets = [];

  for (const { name, matrix } of sheets) {
    if (GUIDE_SHEET.test(cleanText(name))) {
      skippedSheets.push({ name, reason: "Sheet hướng dẫn, không phải danh sách học sinh." });
      continue;
    }
    const rows = Array.isArray(matrix) ? matrix : [];
    const headerIndex = rows.findIndex((row) =>
      (Array.isArray(row) ? row : []).some((cell) => normalize(cell).includes(NAME_HEADER)),
    );
    if (headerIndex < 0) {
      skippedSheets.push({ name, reason: "Không có cột “Họ và tên”." });
      continue;
    }
    const headers = rows[headerIndex].map((cell) => normalize(cell));
    if (isAttendanceSheet(headers, name)) {
      skippedSheets.push({ name, reason: "Sheet điểm danh, không phải danh sách học sinh." });
      continue;
    }
    const findColumn = (words) => headers.findIndex((header) => words.some((word) => header.includes(word)));
    const nameCol = findColumn([NAME_HEADER]);
    const dobCol = findColumn(["ngày sinh"]);
    const phoneCol = findColumn(["số đt", "điện thoại"]);
    const addressCol = findColumn(["địa chỉ"]);
    const noteCol = findColumn(["ghi chú"]);
    const cell = (row, index) => (index >= 0 ? row[index] : "");

    let sheetRows = 0;
    for (let index = headerIndex + 1; index < rows.length; index++) {
      const row = Array.isArray(rows[index]) ? rows[index] : [];
      const fullName = cleanText(cell(row, nameCol));
      if (!fullName || TOTAL_ROW.test(fullName)) continue;
      sheetRows++;
      const rawDate = cell(row, dobCol);
      const dateOfBirth = parseDateCell(rawDate);
      if (dateOfBirth === null) {
        invalidRows.push({
          sheet: name,
          rowNumber: index + 1,
          full_name: fullName,
          reason: `Ngày sinh không hợp lệ (“${cleanText(rawDate)}”).`,
        });
        continue;
      }
      const student = {
        full_name: fullName,
        grade_level: gradeLevel,
        date_of_birth: dateOfBirth,
        contact_phone: normalizePhone(cell(row, phoneCol)),
        address: cleanText(cell(row, addressCol)),
        notes: cleanText(cell(row, noteCol)),
        source_sheet: name,
      };
      const key = studentNameKey(fullName);
      if (seen.has(key)) {
        duplicates.push({ full_name: fullName, sheet: name, firstSheet: seen.get(key) });
        continue;
      }
      seen.set(key, name);
      students.push(student);
    }
    if (sheetRows > 0) sheetsUsed.push(name);
  }

  return {
    students,
    totalRows: students.length + duplicates.length + invalidRows.length,
    sheetsUsed,
    skippedSheets,
    duplicates,
    invalidRows,
  };
}
