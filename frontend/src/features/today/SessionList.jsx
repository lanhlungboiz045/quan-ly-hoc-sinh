import { Link } from "react-router-dom";
import { formatTime } from "../../lib/clock.js";
import { formatDay, formatShortDay, formatWeekday } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";
import { needsMakeup, sessionStatus, weekPath } from "../schedules/weekState.js";

function sessionState(session) {
  const { student_count: total, marked_count: marked } = session;
  if (session.cancelled) return { status: sessionStatus(session), action: "Xem trong lịch", warning: needsMakeup(session) };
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
        const { status, done, warning, ...state } = sessionState(session);
        // Buổi sắp tới chưa phải việc của hôm nay: chỉ mời xem, không mời điểm danh.
        const { action, primary } = upcoming && !session.cancelled ? { action: "Xem buổi" } : state;
        const time = formatTime(session.starts_at);
        const day = showDate === "full" ? formatDay(session.starts_at) : formatShortDay(session.starts_at);
        return (
          <li key={session.id}>
            <span className="session-time">
              {time} – {formatTime(session.ends_at)}
              {showDate && <small>{`${formatWeekday(session.starts_at)} ${day}`}</small>}
            </span>
            <span className="session-class">
              <strong>{session.class_name}</strong>
              {session.location && <small>{session.location}</small>}
              {session.makeup_for && <small>{`Bù cho ${formatShortDay(session.makeup_for.starts_at)}`}</small>}
            </span>
            <span className={`session-status${done ? " is-done" : warning ? " is-warning" : ""}`}>{status}</span>
            <Link
              className={primary ? "session-action is-primary" : "session-action"}
              to={session.cancelled ? weekPath(session) : toPath("attendance", { session: session.id })}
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
