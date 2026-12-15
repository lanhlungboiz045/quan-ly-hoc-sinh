import { formatDateTime, formatMoney } from "./clock.js";

export const statusNames = {
  ACTIVE: "Đang học",
  INACTIVE: "Đã nghỉ",
  PRESENT: "Có mặt",
  ABSENT: "Vắng",
  LATE: "Đi trễ",
  EXCUSED: "Có phép",
  UNPAID: "Chưa thu",
  PARTIAL: "Thu một phần",
  PAID: "Đã thu",
};

export function show(row, key) {
  const value = row[key];
  if (["classes", "teachers"].includes(key)) return value?.map((item) => item.name || item.display_name).join(", ") || "—";
  if (key === "student_count") return Number.isInteger(value) && value >= 0 ? value : "—";
  if (key === "grade_level") return value ? `Khối ${value}` : "—";
  if (key === "is_active") return value ? "Đang hoạt động" : "Đã khóa";
  if (key.endsWith("_vnd")) return formatMoney(value);
  if (["starts_at", "ends_at"].includes(key)) return formatDateTime(value);
  return statusNames[value] || value || "—";
}

// Nhãn cho hộp chọn: buổi học phải kèm ngày giờ, nếu không các buổi của cùng
// một lớp sẽ hiện giống nhau và không chọn đúng được.
export function optionLabel(item) {
  if (item.full_name) return `${item.full_name}${item.class_name ? ` · ${item.class_name}` : ""}`;
  if (item.starts_at) return `${item.class_name ? `${item.class_name} · ` : ""}${formatDateTime(item.starts_at)}`;
  return item.name || `#${item.id}`;
}
