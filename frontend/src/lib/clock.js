const pad = (value) => String(value).padStart(2, "0");

// Ngày "hôm nay" theo giờ địa phương, tính tại thời điểm gọi để không bị kẹt
// ở ngày cũ nếu người dùng để tab mở qua nửa đêm.
export function getToday(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getCurrentMonth(date = new Date()) {
  return getToday(date).slice(0, 7);
}

// Giữ tương thích với các module/test đang import giá trị khởi tạo ban đầu.
export const today = getToday();
export const month = getCurrentMonth();

// Định dạng "YYYY-MM" hợp lệ, dùng để kiểm tra tham số `month` trên URL.
export const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

export function shiftMonth(value, offset) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1 + offset, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

// Năm học Việt Nam bắt đầu từ tháng 8.
export function schoolYear(date = new Date()) {
  const start = date.getMonth() >= 7 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start} – ${start + 1}`;
}

// "YYYY-MM" → "MM/YYYY".
export function formatMonth(value) {
  return monthPattern.test(value) ? `${value.slice(5)}/${value.slice(0, 4)}` : value || "—";
}

export function formatMoney(value) {
  return `${Number(value || 0).toLocaleString("vi-VN")} ₫`;
}
