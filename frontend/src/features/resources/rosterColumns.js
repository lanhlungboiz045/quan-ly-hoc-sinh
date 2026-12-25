import { checkField, rules } from "../../../../shared/validation.js";
import { show } from "../../lib/format.js";
import { cleanText, parseDateCell } from "./excelImport.js";

// Các cột đúng thứ tự file danh sách lớp trên giấy. group: tiêu đề gộp "Đang học".
export const rosterColumns = [
  { key: "full_name", label: "Họ và tên" },
  { key: "call_name", label: "Tên" },
  { key: "date_of_birth", label: "Ngày sinh", type: "date" },
  { key: "gender", label: "Giới tính", type: "gender" },
  { key: "school_class", label: "Lớp", group: "Đang học" },
  { key: "school_name", label: "Trường THCS", group: "Đang học" },
  { key: "address", label: "Địa chỉ (thôn)" },
  { key: "parent_name", label: "Họ tên bố/mẹ" },
  { key: "contact_phone", label: "Số ĐT liên hệ", type: "phone" },
  { key: "registered_subjects", label: "Đăng ký học" },
  { key: "notes", label: "Ghi chú" },
];

export const highlightChoices = [["", "Không"], ["YELLOW", "Vàng"], ["GREEN", "Xanh"]];

export const hasLeft = (row) => row.enrollment_status !== "ACTIVE";

// Tên gọi trống thì lấy tiếng cuối của họ tên, như cột tên trong file Excel.
export const callName = (row) => row.call_name || cleanText(row.full_name).split(" ").at(-1) || "";

export function cellText(row, column) {
  if (column.key === "call_name") return callName(row);
  return row[column.key] ? show(row, column.key) : "";
}

// Đổi chữ người dùng gõ thành giá trị lưu: { value } hoặc { error }.
export function parseCell(column, text) {
  const value = column.type === "date" ? parseDateCell(text) : text;
  if (value === null) return { error: "Ngày sinh cần có dạng ngày/tháng/năm, ví dụ 5/10/2012." };
  return checkField(rules.students[column.key], value);
}
