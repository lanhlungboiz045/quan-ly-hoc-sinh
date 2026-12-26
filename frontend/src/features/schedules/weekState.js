import { formatDay } from "../../lib/format.js";

const DAY_MS = 86_400_000;

// Tính theo UTC để không lệch ngày theo múi giờ của máy.
const addDays = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);

/** Thứ Hai của tuần có ngày đó. */
export const weekStart = (day) => addDays(day, 1 - (new Date(`${day}T00:00:00Z`).getUTCDay() || 7));
export const shiftWeek = (monday, count) => addDays(monday, count * 7);
export const weekDays = (monday) => Array.from({ length: 7 }, (_, index) => addDays(monday, index));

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

export function sessionStatus(session, today) {
  const { student_count: total, marked_count: marked } = session;
  if (needsMakeup(session)) return "Nghỉ · chưa xếp bù";
  if (session.cancelled) return session.makeup ? `Nghỉ · bù ${formatDay(session.makeup.starts_at).slice(0, 5)}` : "Nghỉ · không cần bù";
  if (!total) return "Chưa có học sinh";
  if (marked >= total) return "✓ Đã điểm danh";
  if (session.starts_at.slice(0, 10) < today) return `! Thiếu điểm danh ${marked}/${total}`;
  return marked ? `${marked}/${total} em` : `${total} em`;
}
