// Lịch lặp hằng tuần, dùng chung cho hộp thoại tạo buổi học và API.
const DAY_MS = 86_400_000;

export const MAX_BULK_SESSIONS = 200;
export const MAX_RANGE_DAYS = 366;

export const daysBetween = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;

/** slots: { [thứ, 1 = thứ Hai … 7 = Chủ nhật]: { start: "HH:mm", end: "HH:mm" } }. Tính theo UTC để không lệch ngày. */
export function buildWeeklySessions({ from, to, slots }) {
  const first = Date.parse(`${from}T00:00:00Z`);
  const count = Math.min(daysBetween(from, to), MAX_RANGE_DAYS);
  const sessions = [];
  for (let index = 0; index <= count; index++) {
    const date = new Date(first + index * DAY_MS);
    const slot = slots[date.getUTCDay() || 7];
    const day = date.toISOString().slice(0, 10);
    if (slot) sessions.push({ starts_at: `${day}T${slot.start}`, ends_at: `${day}T${slot.end}` });
  }
  return sessions;
}

// Buổi này kết thúc đúng lúc buổi kia bắt đầu thì không tính là trùng.
export function sessionsOverlap(left, right) {
  const minute = (value) => String(value).slice(0, 16);
  return minute(left.starts_at) < minute(right.ends_at) && minute(right.starts_at) < minute(left.ends_at);
}
