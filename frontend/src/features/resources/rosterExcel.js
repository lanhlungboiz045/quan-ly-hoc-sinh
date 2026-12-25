import { schoolYear } from "../../lib/clock.js";
import { excelDate, sheetTitle, writeStyledFile } from "../../lib/excelFile.js";
import { formatDay, show } from "../../lib/format.js";
import { callName, hasLeft, rosterColumns } from "./rosterColumns.js";

export const HEADER_ROWS = 4; // Hai dòng tiêu đề, hai dòng đầu cột.
const WIDTHS = { full_name: 26, call_name: 10, date_of_birth: 12, gender: 8, grade_level: 7, school_class: 8, school_name: 18, address: 18, parent_name: 24, contact_phone: 14, notes: 32, status: 12, classes: 22 };
const CENTERED = new Set(["gender", "grade_level", "school_class", "school_name", "subject", "status"]);
const gradeColumn = { key: "grade_level", label: "Khối" };

const splitSubjects = (value) => String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
const columnOf = (key) => rosterColumns.find((column) => column.key === key);

// Mỗi môn một cột đánh số 1, đúng kiểu file danh sách lớp nên nhập lại được.
function withSubjects(columns, subjects) {
  return columns.flatMap((column) =>
    column.key === "registered_subjects"
      ? subjects.map((subject) => ({ key: "subject", subject, label: `Đăng ký học ${subject}` }))
      : [column]);
}

// Cột của file học sinh (mẫu nhập và file xuất): như danh sách lớp, thêm Khối và ghi rõ "Tên gọi".
export function studentFileColumns(subjects, extra = []) {
  const [name, , ...rest] = rosterColumns;
  return withSubjects([name, { ...columnOf("call_name"), label: "Tên gọi" }, gradeColumn, ...rest, ...extra], subjects);
}

function noteText(row) {
  const left = hasLeft(row) && row.left_on && !/nghỉ|thôi học/i.test(row.notes || "")
    ? `Nghỉ từ ${formatDay(row.left_on)}`
    : "";
  return [row.notes, left].filter(Boolean).join(". ");
}

function cellValue(row, column) {
  if (column.subject) return splitSubjects(row.registered_subjects).includes(column.subject) ? 1 : null;
  if (column.key === "call_name") return callName(row);
  if (column.key === "notes") return noteText(row) || null;
  if (column.type === "date") return excelDate(row[column.key]);
  if (["status", "classes"].includes(column.key)) return show(row, column.key).replace(/^—$/, "") || null;
  return row[column.key] || null;
}

/** Sheet danh sách học sinh kiểu file giấy. rows: các dòng dữ liệu đã xếp theo columns. */
export function rosterSheet(XLSX, { titles, columns, rows, kindOf, fillOf, choices }) {
  const blank = Array(columns.length).fill(null);
  const sheet = XLSX.utils.aoa_to_sheet([
    ...titles.map((title) => [title, ...blank]),
    ["STT", ...columns.map((column, index) => {
      if (!column.group) return column.label;
      return columns[index - 1]?.group === column.group ? null : column.group;
    })],
    [null, ...columns.map((column) => (column.group ? column.label : null))],
    ...rows.map((row, index) => [index + 1, ...row]),
  ], { sheetStubs: true });
  sheet["!cols"] = [{ wch: 6 }, ...columns.map((column) => ({ wch: WIDTHS[column.key] || 11 }))];
  const merge = (r1, c1, r2, c2) => ({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } });
  const merges = [merge(0, 0, 0, columns.length), merge(1, 0, 1, columns.length), merge(2, 0, 3, 0)];
  columns.forEach((column, index) => {
    const col = index + 1;
    if (!column.group) merges.push(merge(2, col, 3, col));
    else if (columns[index - 1]?.group !== column.group) merges.push(merge(2, col, 2, col + 1));
  });
  sheet["!merges"] = merges;
  const layout = {
    frozenRows: HEADER_ROWS,
    choices,
    fillOf: (r) => (fillOf && r >= HEADER_ROWS ? fillOf(r - HEADER_ROWS) : ""),
    kindOf: (r, c) => {
      if (r < 2) return "title";
      if (r < HEADER_ROWS) return "head";
      const column = columns[c - 1];
      if (!column || CENTERED.has(column.key)) return "center";
      return kindOf?.(column) || (column.type === "date" ? "date" : "text");
    },
  };
  return { sheet, layout };
}

function createListFile(XLSX, { name, titles, columns, rows }) {
  const { sheet, layout } = rosterSheet(XLSX, {
    titles,
    columns,
    rows: rows.map((row) => columns.map((column) => cellValue(row, column))),
    fillOf: (index) => rows[index].highlight,
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetTitle(name, "Danh sách lớp"));
  return writeStyledFile(XLSX, workbook, [layout]);
}

const subjectsOf = (rows) => [...new Set(rows.flatMap((row) => splitSubjects(row.registered_subjects)))];
const yearTitle = (date) => `NĂM HỌC ${schoolYear(date)}`;

/** Danh sách của một lớp, giống file giấy: cột tên gọi để trống tiêu đề. */
export function createRosterFile(XLSX, className, rows, date = new Date()) {
  const columns = rosterColumns.map((column) => (column.key === "call_name" ? { ...column, label: null } : column));
  return createListFile(XLSX, {
    name: className,
    titles: [`DANH SÁCH HỌC SINH LỚP ${className}`, yearTitle(date)],
    columns: withSubjects(columns, subjectsOf(rows)),
    rows,
  });
}

/** Danh sách học sinh toàn trung tâm; nhập lại được bằng nút Nhập Excel. */
export function createStudentListFile(XLSX, rows, date = new Date()) {
  const extra = [{ key: "status", label: "Tình trạng" }, { key: "classes", label: "Lớp học thêm" }];
  return createListFile(XLSX, {
    name: "Danh sách học sinh",
    titles: ["DANH SÁCH HỌC SINH", yearTitle(date)],
    columns: studentFileColumns(subjectsOf(rows), extra),
    rows,
  });
}
