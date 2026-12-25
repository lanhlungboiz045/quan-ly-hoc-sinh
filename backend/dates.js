import { isValidDate, localToday } from "../shared/validation.js";

export { isValidDate };

const WALL_CLOCK_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
const pad = (value) => String(value).padStart(2, "0");

/**
 * Giờ học được lưu dưới dạng giờ địa phương "YYYY-MM-DDTHH:mm:ss" (không kèm Z).
 * Nhờ vậy date(starts_at) và báo cáo theo tháng luôn khớp với ngày trên lịch của
 * trung tâm, kể cả buổi học trước 07:00 hoặc sau 17:00 giờ Việt Nam.
 * Giá trị ISO có hậu tố Z (dữ liệu cũ) được quy đổi sang giờ địa phương của máy chủ.
 */
export function toWallClock(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (WALL_CLOCK_PATTERN.test(text)) {
    const [date, time] = text.split("T");
    if (!isValidDate(date)) return null;
    const [hours, minutes, seconds = "00"] = time.split(":");
    if (Number(hours) > 23 || Number(minutes) > 59 || Number(seconds) > 59) return null;
    return `${date}T${hours}:${minutes}:${seconds}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(text)) return null;
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) return null;
  const date = new Date(parsed);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function wallClockDate(value) {
  return typeof value === "string" ? value.slice(0, 10) : "";
}

export const localDateString = localToday;
