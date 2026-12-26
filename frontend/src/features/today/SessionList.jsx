import { Link } from "react-router-dom";
import { formatTime } from "../../lib/clock.js";
import { formatDay, formatWeekday } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";

function sessionState({ student_count: total, marked_count: marked }) {
  if (!total) return { status: "Chưa có học sinh", action: "Xem buổi" };
  if (!marked) return { status: `${total} em`, action: "Điểm danh", primary: true };
  if (marked < total) return { status: `${marked}/${total} em`, action: "Điểm danh", primary: true };
  return { status: "Đã điểm danh", action: "Xem lại", done: true };
}

// showDate: true ghi ngày "dd/MM", "full" ghi "dd/MM/yyyy" cho danh sách trải qua nhiều năm.
export default function SessionList({ sessions, showDate = false, upcoming = false, label }) {
  return (
    <ul className="session-list" aria-label={label}>
      {sessions.map((session) => {
        const { status, done, ...state } = sessionState(session);
        // Buổi sắp tới chưa phải việc của hôm nay: chỉ mời xem, không mời điểm danh.
        const { action, primary } = upcoming ? { action: "Xem buổi" } : state;
        const time = formatTime(session.starts_at);
        const fullDay = formatDay(session.starts_at);
        const day = showDate === "full" ? fullDay : fullDay.slice(0, 5);
        return (
          <li key={session.id}>
            <span className="session-time">
              {time} – {formatTime(session.ends_at)}
              {showDate && <small>{`${formatWeekday(session.starts_at)} ${day}`}</small>}
            </span>
            <span className="session-class">
              <strong>{session.class_name}</strong>
              {session.location && <small>{session.location}</small>}
            </span>
            <span className={done ? "session-status is-done" : "session-status"}>{status}</span>
            <Link
              className={primary ? "session-action is-primary" : "session-action"}
              to={toPath("attendance", { session: session.id })}
              aria-label={`${action} ${session.class_name} lúc ${time}${showDate ? ` ngày ${day}` : ""}`}
            >
              {action}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
