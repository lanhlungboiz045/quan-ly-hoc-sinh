import { checkField, normalizePhone, rules } from "../../../../shared/validation.js";

export { normalizePhone };

const pad = (value) => String(value).padStart(2, "0");

const NAME_HEADER = "họ và tên";
const TOTAL_ROW = /^tổng/i;
const ATTENDANCE_HEADER = /^buổi(\s|\d|$)/;
const ATTENDANCE_SHEET = /^(đd|dd)\b/i;
const REGISTRATION_SHEET = /^(ds|danh sách)\s*(đk|đăng ký)\b/i;
const GUIDE_SHEET = /^(hướng dẫn|huong dan|guide|instructions?)\b/i;
const SUBJECT_TERMS = new Set([
  "toán", "văn", "ngữ văn", "anh", "tiếng anh", "lý", "vật lý", "hóa", "hóa học",
  "sinh", "sinh học", "sử", "lịch sử", "địa", "địa lý", "gdcd", "giáo dục công dân",
  "tin", "tin học", "công nghệ",
]);
const GENERIC_SUBJECT_WORDS = new Set(["môn", "môn học", "học"]);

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

const swapDayMonth = (iso) => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1-$3-$2");

// Chỉ coi là hai em khác nhau khi cùng tên mà ngày sinh và số điện thoại đều khác.
// Cùng một em hay bị gõ đảo ngày/tháng giữa các sheet, nên không dựa vào riêng ngày sinh.
export function isSameStudent(left, right) {
  if (studentNameKey(left.full_name) !== studentNameKey(right.full_name)) return false;
  if (left.contact_phone && left.contact_phone === right.contact_phone) return true;
  if (!left.date_of_birth || !right.date_of_birth) return true;
  return [right.date_of_birth, swapDayMonth(right.date_of_birth)].includes(left.date_of_birth);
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

// Màu nền ô → màu đánh dấu dòng. Chỉ nhận vàng và xanh lá, bỏ qua nền nhạt trang trí.
export function highlightFromRgb(rgb) {
  const match = /([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(rgb || "");
  if (!match) return "";
  const [red, green, blue] = match.slice(1).map((part) => parseInt(part, 16));
  const max = Math.max(red, green, blue);
  const range = max - Math.min(red, green, blue);
  if (max < 100 || range / max < 0.3 || blue === max) return "";
  const hue = green === max ? 120 + (60 * (blue - red)) / range : (60 * (green - blue)) / range;
  if (hue >= 40 && hue < 70) return "YELLOW";
  return hue >= 70 && hue <= 170 ? "GREEN" : "";
}

// Đọc sheet thành mảng dòng. Khi đọc file kèm màu, thư viện đổi ô có định dạng ngày thành
// đối tượng Date (ô trống thành "Invalid Date"); bỏ định dạng để luôn nhận số serial gốc.
export function sheetMatrix(XLSX, sheet) {
  const plain = Object.fromEntries(
    Object.entries(sheet).map(([key, value]) => [key, key.startsWith("!") ? value : { ...value, z: undefined }]),
  );
  return XLSX.utils.sheet_to_json(plain, { header: 1, defval: "", raw: true });
}

// Ma trận màu cùng chỉ số dòng/cột với sheet_to_json (đều tính từ ô đầu của vùng dữ liệu).
export function sheetHighlights(XLSX, sheet) {
  if (!sheet?.["!ref"]) return [];
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const rows = [];
  for (let row = range.s.r; row <= range.e.r; row++) {
    const cells = [];
    for (let col = range.s.c; col <= range.e.c; col++) {
      const style = sheet[XLSX.utils.encode_cell({ r: row, c: col })]?.s;
      const highlight = style?.patternType === "solid" ? highlightFromRgb(style.fgColor?.rgb) : "";
      if (highlight) cells[col - range.s.c] = highlight;
    }
    rows.push(cells);
  }
  return rows;
}

function isAttendanceSheet(headers, sheetName) {
  return headers.some((header) => ATTENDANCE_HEADER.test(header)) || ATTENDANCE_SHEET.test(cleanText(sheetName));
}

function isSubheaderRow(row) {
  if (!Array.isArray(row)) return false;
  const cells = row.map(normalize).filter(Boolean);
  if (!cells.length) return false;
  return cells.every((text) =>
    SUBJECT_TERMS.has(text) || /^(lớp|trường|phân hiệu)(\s|\(|$)/.test(text),
  );
}

function findColumns(headerRow, subRow) {
  const headers = (Array.isArray(headerRow) ? headerRow : []).map(normalize);
  const subs = (Array.isArray(subRow) ? subRow : []).map(normalize);
  const count = Math.max(headers.length, subs.length);
  const descriptors = [];
  let lastMain = "";
  for (let index = 0; index < count; index++) {
    const main = headers[index] || "";
    if (main) lastMain = main;
    const sub = subs[index] || "";
    descriptors.push({ index, main, sub, effectiveMain: main || lastMain });
  }

  const claimed = new Set();
  const claim = (predicate) => {
    const found = descriptors.find((descriptor) => !claimed.has(descriptor.index) && predicate(descriptor));
    if (!found) return -1;
    claimed.add(found.index);
    return found.index;
  };

  const nameCol = descriptors.find((descriptor) => descriptor.main.includes(NAME_HEADER))?.index ?? -1;
  if (nameCol < 0) return null;
  claimed.add(nameCol);

  const combined = (descriptor) => `${descriptor.main} ${descriptor.sub}`.trim();
  let callNameCol = claim((descriptor) =>
    ["tên gọi", "tên thường gọi", "biệt danh"].some((word) => combined(descriptor).includes(word)),
  );
  if (callNameCol < 0 && nameCol + 1 < count && !headers[nameCol + 1] && !subs[nameCol + 1]) {
    // Một số mẫu để trống tiêu đề cột ngay sau “Họ và tên” và ghi tên gọi của học sinh vào đó.
    callNameCol = nameCol + 1;
    claimed.add(callNameCol);
  }
  const dobCol = claim((descriptor) => combined(descriptor).includes("ngày sinh"));
  const genderCol = claim((descriptor) => combined(descriptor).includes("giới tính"));
  const schoolClassCol = claim((descriptor) =>
    descriptor.sub === "lớp" || /^lớp(\s|$)/.test(descriptor.main),
  );
  const schoolNameCol = claim((descriptor) =>
    descriptor.sub.includes("trường")
    || descriptor.main.includes("trường")
    || descriptor.sub.includes("phân hiệu"),
  );
  const gradeCol = claim((descriptor) => /^khối(\s|$)/.test(combined(descriptor)));
  const addressCol = claim((descriptor) => combined(descriptor).includes("địa chỉ"));
  const parentNameCol = claim((descriptor) =>
    ["bố/mẹ", "cha/mẹ", "bố mẹ", "cha mẹ", "phụ huynh", "họ tên bố", "họ tên mẹ"].some((word) =>
      combined(descriptor).includes(word),
    ),
  );
  const phoneCol = claim((descriptor) => {
    const text = combined(descriptor);
    return text.includes("số đt") || text.includes("điện thoại") || text.includes("sđt");
  });
  const noteCol = claim((descriptor) => combined(descriptor).includes("ghi chú"));

  const subjectCols = [];
  for (const descriptor of descriptors) {
    if (claimed.has(descriptor.index)) continue;
    const main = descriptor.main || descriptor.effectiveMain;
    if (!main.includes("đăng ký") && !/^đk(\s|$)/.test(main)) continue;
    let subject = "";
    if (descriptor.sub && !GENERIC_SUBJECT_WORDS.has(descriptor.sub)) {
      subject = descriptor.sub;
    } else {
      const stripped = main.replace(/^(đăng ký(\s+học)?|đk(\s+học)?)\s*/u, "").trim();
      if (stripped && !GENERIC_SUBJECT_WORDS.has(stripped) && !stripped.startsWith("môn")) subject = stripped;
    }
    if (!subject) continue;
    subjectCols.push({
      index: descriptor.index,
      subject: subject.charAt(0).toLocaleUpperCase("vi") + subject.slice(1),
    });
    claimed.add(descriptor.index);
  }

  return {
    nameCol,
    callNameCol,
    dobCol,
    genderCol,
    gradeCol,
    schoolClassCol,
    schoolNameCol,
    addressCol,
    parentNameCol,
    phoneCol,
    noteCol,
    subjectCols,
  };
}

function analyzeRosterSheet(name, matrix) {
  if (GUIDE_SHEET.test(cleanText(name))) {
    return { skipped: { name, reason: "Sheet hướng dẫn, không phải danh sách học sinh." } };
  }
  const rows = Array.isArray(matrix) ? matrix : [];
  const headerIndex = rows.findIndex((row) =>
    (Array.isArray(row) ? row : []).some((cell) => normalize(cell).includes(NAME_HEADER)),
  );
  if (headerIndex < 0) {
    return { skipped: { name, reason: "Không có cột “Họ và tên”." } };
  }
  const headerRow = rows[headerIndex];
  const headers = headerRow.map((cell) => normalize(cell));
  if (isAttendanceSheet(headers, name)) {
    return { skipped: { name, reason: "Sheet điểm danh, không phải danh sách học sinh." } };
  }
  const subRow = isSubheaderRow(rows[headerIndex + 1]) ? rows[headerIndex + 1] : [];
  const layout = findColumns(headerRow, subRow);
  if (!layout) {
    return { skipped: { name, reason: "Không có cột “Họ và tên”." } };
  }
  return {
    rows,
    headerIndex,
    dataStartIndex: headerIndex + (subRow.length ? 2 : 1),
    layout,
  };
}

const cell = (row, index) => (index >= 0 ? row[index] : "");

function isRegistrationChecked(value) {
  if (value === null || value === undefined || value === "") return false;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "boolean") return value;
  const text = normalize(value);
  return !["0", "không", "khong", "no", "false", "không đăng ký", "không học"].includes(text);
}

function subjectSummary(row, layout) {
  const seen = new Set();
  const subjects = [];
  for (const { index, subject } of layout.subjectCols) {
    if (!isRegistrationChecked(cell(row, index))) continue;
    const key = subject.toLocaleLowerCase("vi");
    if (seen.has(key)) continue;
    seen.add(key);
    subjects.push(subject);
  }
  return subjects.join(", ");
}

// Đọc một dòng thành { student, warnings }, hoặc { invalid } khi họ tên không dùng được.
// Ô khác bị sai thì để trống và ghi vào warnings, không bỏ cả học sinh.
function extractStudent(row, layout, gradeLevel, sheetName, rowNumber) {
  const fullName = cleanText(cell(row, layout.nameCol));
  const problem = (reason) => ({ sheet: sheetName, rowNumber, full_name: fullName, reason });
  const name = checkField(rules.students.full_name, fullName);
  if (name.error) return { invalid: problem(name.error) };

  const rawDate = cell(row, layout.dobCol);
  const raw = {
    date_of_birth: parseDateCell(rawDate) ?? cleanText(rawDate),
    contact_phone: cell(row, layout.phoneCol),
    address: cleanText(cell(row, layout.addressCol)),
    notes: cleanText(cell(row, layout.noteCol)),
    call_name: cleanText(cell(row, layout.callNameCol)),
    gender: cleanText(cell(row, layout.genderCol)),
    school_class: cleanText(cell(row, layout.schoolClassCol)),
    school_name: cleanText(cell(row, layout.schoolNameCol)),
    parent_name: cleanText(cell(row, layout.parentNameCol)),
    registered_subjects: subjectSummary(row, layout),
  };
  const student = { full_name: name.value, grade_level: gradeLevel, source_sheet: sheetName };
  const warnings = [];
  for (const [key, value] of Object.entries(raw)) {
    const result = checkField(rules.students[key], value);
    student[key] = result.error ? "" : result.value;
    if (result.error) warnings.push(problem(`${result.error} Trong file ghi “${cleanText(value).slice(0, 60)}”.`));
  }
  const rawGrade = cleanText(cell(row, layout.gradeCol)).replace(/^khối\s*/i, "");
  if (rawGrade) {
    const grade = checkField(rules.students.grade_level, rawGrade);
    if (grade.error) warnings.push(problem(`${grade.error} Trong file ghi “${rawGrade.slice(0, 60)}”.`));
    else Object.assign(student, { grade_level: grade.value, grade_from_file: true });
  }
  return { student, warnings };
}

/**
 * Đọc danh sách học sinh từ các sheet của một workbook Excel.
 * sheets: [{ name, matrix }] — matrix là mảng dòng (sheet_to_json với header: 1, raw: true).
 */
export function parseStudentSheets(sheets, { gradeLevel = 9 } = {}) {
  const students = [];
  const duplicates = [];
  const invalidRows = [];
  const warnings = [];
  const sheetsUsed = [];
  const skippedSheets = [];

  for (const { name, matrix } of sheets) {
    const info = analyzeRosterSheet(name, matrix);
    if (info.skipped) {
      skippedSheets.push(info.skipped);
      continue;
    }
    const { rows, dataStartIndex, layout } = info;
    let sheetRows = 0;
    for (let index = dataStartIndex; index < rows.length; index++) {
      const row = Array.isArray(rows[index]) ? rows[index] : [];
      const fullName = cleanText(cell(row, layout.nameCol));
      if (!fullName || TOTAL_ROW.test(fullName)) continue;
      sheetRows++;
      const extracted = extractStudent(row, layout, gradeLevel, name, index + 1);
      if (extracted.invalid) {
        invalidRows.push(extracted.invalid);
        continue;
      }
      const first = students.find((student) => isSameStudent(student, extracted.student));
      if (first) {
        duplicates.push({ full_name: fullName, sheet: name, firstSheet: first.source_sheet });
        continue;
      }
      students.push(extracted.student);
      warnings.push(...extracted.warnings);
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
    warnings,
  };
}

function sheetTitleText(rows, headerIndex) {
  return rows
    .slice(0, headerIndex)
    .map((row) => (Array.isArray(row) ? row : []).map(cleanText).filter(Boolean).join(" "))
    .filter(Boolean)
    .join(" ");
}

function inferGradeLevel(text) {
  const matches = [...String(text || "").matchAll(/(?<!\d)([6-9])(?!\d)/g)];
  return matches.length ? Number(matches[matches.length - 1][1]) : 9;
}

function suggestClassName(sheetName, rows, headerIndex) {
  const fromSheet = cleanText(sheetName).replace(/^lớp\s+(?=\D)/i, "");
  if (fromSheet && !/^sheet\s*\d+$/i.test(fromSheet)) return fromSheet;
  const titles = rows
    .slice(0, headerIndex)
    .map((row) => (Array.isArray(row) ? row.map(cleanText).filter(Boolean).join(" ") : ""))
    .filter(Boolean);
  for (const title of titles) {
    if (/đăng ký|đk học|lên lớp/i.test(title)) continue;
    const match = title.match(/(?:^|\s)lớp\s+(.+)$/i);
    if (match) {
      const candidate = cleanText(match[1]).replace(/^lớp\s+/i, "");
      if (candidate) return candidate;
    }
  }
  return fromSheet || "Lớp nhập Excel";
}

/**
 * Đọc danh sách lớp từ workbook: mỗi sheet có cột “Họ và tên” là một lớp ứng viên.
 * Trả về tên lớp gợi ý (sửa được ở hộp thoại xem trước), khối và học sinh kèm hồ sơ mở rộng.
 */
export function parseClassSheets(sheets) {
  const classes = [];
  const skippedSheets = [];

  for (const { name, matrix, highlights } of sheets) {
    if (REGISTRATION_SHEET.test(cleanText(name))) {
      skippedSheets.push({ name, reason: "Sheet tổng hợp đăng ký, không phải danh sách lớp." });
      continue;
    }
    const info = analyzeRosterSheet(name, matrix);
    if (info.skipped) {
      skippedSheets.push(info.skipped);
      continue;
    }
    const { rows, headerIndex, dataStartIndex, layout } = info;
    const titleText = sheetTitleText(rows, headerIndex);
    const gradeLevel = inferGradeLevel(`${name} ${titleText}`);
    const students = [];
    const seen = new Map();
    const duplicates = [];
    const invalidRows = [];
    const warnings = [];
    let totalRows = 0;

    for (let index = dataStartIndex; index < rows.length; index++) {
      const row = Array.isArray(rows[index]) ? rows[index] : [];
      const fullName = cleanText(cell(row, layout.nameCol));
      if (!fullName || TOTAL_ROW.test(fullName)) continue;
      totalRows++;
      const extracted = extractStudent(row, layout, gradeLevel, name, index + 1);
      if (extracted.invalid) {
        invalidRows.push(extracted.invalid);
        continue;
      }
      const key = studentNameKey(fullName);
      if (seen.has(key)) {
        duplicates.push({
          full_name: fullName,
          sheet: name,
          firstSheet: name,
          firstRowNumber: seen.get(key),
          rowNumber: index + 1,
        });
        continue;
      }
      seen.set(key, index + 1);
      const highlight = highlights?.[index]?.[layout.nameCol];
      // Trong một lớp, mọi học sinh theo khối của lớp.
      const student = { ...extracted.student, grade_level: gradeLevel, ...(highlight && { highlight }) };
      delete student.grade_from_file;
      students.push(student);
      warnings.push(...extracted.warnings);
    }

    if (!students.length) {
      skippedSheets.push({
        name,
        reason: totalRows > 0 ? "Không có học sinh hợp lệ trong sheet." : "Sheet không có học sinh.",
      });
      continue;
    }
    classes.push({
      sheet: name,
      suggestedName: suggestClassName(name, rows, headerIndex),
      gradeLevel,
      students,
      totalRows,
      duplicates,
      invalidRows,
      warnings,
    });
  }

  return { classes, skippedSheets };
}
