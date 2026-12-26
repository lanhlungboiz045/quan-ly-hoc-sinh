import { formatDateTime, formatMoney, formatMonth } from "./clock.js";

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

// Ngày thuần "YYYY-MM-DD" → "DD/MM/YYYY", không qua Date để tránh lệch ngày theo múi giờ.
export function formatDay(value) {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  return day ? `${day[3]}/${day[2]}/${day[1]}` : value || "—";
}

// "YYYY-MM-DD…" → "DD/MM".
export const formatShortDay = (value) => formatDay(value).slice(0, 5);

// "YYYY-MM-DD…" → "Thứ Bảy". Dựng Date theo giờ địa phương vì new Date("YYYY-MM-DD") hiểu là UTC.
export function formatWeekday(value) {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  if (!day) return value || "—";
  return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])).toLocaleDateString("vi-VN", { weekday: "long" });
}

// "YYYY-MM-DD" → "Thứ Bảy, 26/12/2026".
export function formatLongDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value || "")) return value || "—";
  return `${formatWeekday(value)}, ${formatDay(value)}`;
}

export function show(row, key) {
  const value = row[key];
  if (["classes", "teachers"].includes(key)) return value?.map((item) => item.name || item.display_name).join(", ") || "—";
  if (key === "student_count") return Number.isInteger(value) && value >= 0 ? value : "—";
  if (key === "grade_level") return value ? `Khối ${value}` : "—";
  if (key === "is_active") return value ? "Đang hoạt động" : "Đã khóa";
  if (key.endsWith("_vnd")) return formatMoney(value);
  if (key === "date_of_birth") return formatDay(value);
  if (key === "billing_month") return formatMonth(value);
  return statusNames[value] || value || "—";
}

// Nhãn cho hộp chọn: buổi học phải kèm ngày giờ, nếu không các buổi của cùng
// một lớp sẽ hiện giống nhau và không chọn đúng được.
export function optionLabel(item) {
  if (item.full_name) return `${item.full_name}${item.class_name ? ` · ${item.class_name}` : ""}`;
  if (item.starts_at) return `${item.class_name ? `${item.class_name} · ` : ""}${formatDateTime(item.starts_at)}`;
  return item.name || `#${item.id}`;
}
