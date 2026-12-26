import { formatShortDay } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

// Tính theo UTC để không lệch ngày theo múi giờ của máy.
const addDays = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);

/** Thứ Hai của tuần có ngày đó. */
export const weekStart = (day) => addDays(day, 1 - (new Date(`${day}T00:00:00Z`).getUTCDay() || 7));
export const weekOf = (session) => weekStart(session.starts_at.slice(0, 10));
/** Đường dẫn mở buổi đó trong lịch tuần. */
export const weekPath = (session) => toPath("schedules", { week: weekOf(session), session: session.id });
export const shiftWeek = (monday, count) => addDays(monday, count * 7);
export const weekDays = (monday) => Array.from({ length: 7 }, (_, index) => addDays(monday, index));

const minuteTime = (value) => Date.parse(`${value.slice(0, 16)}Z`);

/** Giờ kết thúc "YYYY-MM-DDTHH:mm" sau số phút đó; rỗng khi giờ bắt đầu còn trống hay gõ dở. */
export function endAfter(startsAt, minutes) {
  const end = new Date(minuteTime(startsAt) + minutes * MINUTE_MS);
  return Number.isNaN(end.getTime()) ? "" : end.toISOString().slice(0, 16);
}

/** Giá trị ban đầu của biểu mẫu xếp bù cho một buổi nghỉ; duration tính bằng phút. */
export const makeupForm = (session) => ({
  title: `Xếp buổi bù cho ${formatShortDay(session.starts_at)}`,
  makeup_for: session.id,
  class_id: session.class_id,
  class_name: session.class_name,
  location: session.location,
  starts_at: "",
  ends_at: "",
  notes: "",
  duration: (minuteTime(session.ends_at) - minuteTime(session.starts_at)) / MINUTE_MS,
});

/** times: mọi giờ bắt đầu trong tuần, dùng làm hàng của lưới; mỗi ngày chỉ có ô ở những giờ có buổi. */
export function arrangeWeek(monday, sessions) {
  const timeOf = (session) => session.starts_at.slice(11, 16);
  const times = [...new Set(sessions.map(timeOf))].sort();
  const days = weekDays(monday).map((day) => {
    const daySessions = sessions.filter((session) => session.starts_at.slice(0, 10) === day);
    const slots = times
      .map((time) => ({ time, sessions: daySessions.filter((session) => timeOf(session) === time) }))
      .filter((slot) => slot.sessions.length);
    return { day, slots };
  });
  return { times, days };
}

export const needsMakeup = (session) => session.cancelled && !session.makeup && !session.makeup_skipped;

function cancelledStatus({ makeup, makeup_skipped: skipped }) {
  if (!makeup) return skipped ? "Nghỉ · không cần bù" : "Nghỉ · chưa xếp bù";
  const day = formatShortDay(makeup.starts_at);
  return makeup.cancelled ? `Nghỉ · buổi bù ${day} cũng nghỉ` : `Nghỉ · bù ${day}`;
}

export function sessionStatus(session, today) {
  const { student_count: total, marked_count: marked } = session;
  if (session.cancelled) return cancelledStatus(session);
  if (!total) return "Chưa có học sinh";
  if (marked >= total) return "✓ Đã điểm danh";
  if (session.starts_at.slice(0, 10) < today) return `! Thiếu điểm danh ${marked}/${total}`;
  return marked ? `${marked}/${total} em` : `${total} em`;
}
