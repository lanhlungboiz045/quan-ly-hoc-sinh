const now = new Date();
const pad = (value) => String(value).padStart(2, "0");

// Ngày "hôm nay" theo giờ địa phương, không dùng toISOString() để tránh lùi ngày
// khi thao tác vào sáng sớm (UTC vẫn còn là ngày hôm trước).
export const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
export const month = today.slice(0, 7);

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

export function formatMoney(value) {
  return `${Number(value || 0).toLocaleString("vi-VN")} ₫`;
}
