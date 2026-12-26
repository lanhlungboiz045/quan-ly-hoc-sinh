import { formatTime } from "../../lib/clock.js";
import { formatDay, formatWeekday } from "../../lib/format.js";
import { arrangeWeek, needsMakeup, sessionStatus } from "./weekState.js";

export function SessionStatus({ session, today }) {
  const status = sessionStatus(session, today);
  const tone = status.startsWith("✓") ? " is-done" : status.startsWith("!") || needsMakeup(session) ? " is-warning" : "";
  return (
    <>
      <span className={`week-status${tone}`}>{status}</span>
      {session.makeup_for && (
        <>
          {" "}
          <span className="week-status is-makeup">{`Bù cho ${formatDay(session.makeup_for.starts_at).slice(0, 5)}`}</span>
        </>
      )}
    </>
  );
}

// Khoảng trắng giữa các dòng là để tên nút đọc lên không dính chữ.
function SessionButton({ session, today, onOpen }) {
  return (
    <button
      type="button"
      className={`week-session${session.cancelled ? " is-cancelled" : ""}`}
      data-session={session.id}
      aria-haspopup="dialog"
      onClick={(event) => {
        // Cú thứ hai của bấm đúp sẽ thêm một mục lịch sử thừa.
        if (event.detail < 2) onOpen(session);
      }}
    >
      <span className="week-time">{`${formatTime(session.starts_at)} – ${formatTime(session.ends_at)}`}</span>{" "}
      <strong>{session.class_name}</strong>{" "}
      {session.location && <small>{session.location}</small>}{" "}
      <SessionStatus session={session} today={today} />
    </button>
  );
}

// Một cấu trúc cho mọi cỡ màn: app.css xếp thành lưới từ 1081px, dưới đó là danh sách theo ngày.
export default function WeekGrid({ ref, monday, today, sessions, onOpen }) {
  const { times, days } = arrangeWeek(monday, sessions);
  return (
    <div ref={ref} className="week-grid" style={{ "--week-rows": times.length }}>
      {days.map(({ day, slots }, index) => (
        <section
          key={day}
          className={`week-day${day === today ? " is-today" : ""}`}
          style={{ "--week-column": index + 1 }}
          aria-labelledby={`week-${day}`}
        >
          <h3 id={`week-${day}`}>
            {`${formatWeekday(day)} ${formatDay(day).slice(0, 5)}`}
            {day === today && <> <span>Hôm nay</span></>}
          </h3>
          {slots.length ? (
            <ul>
              {slots.map((slot) => (
                <li key={slot.time} style={{ "--week-row": times.indexOf(slot.time) + 2 }}>
                  {slot.sessions.map((session) => (
                    <SessionButton key={session.id} session={session} today={today} onOpen={onOpen} />
                  ))}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Không có buổi</p>
          )}
        </section>
      ))}
    </div>
  );
}
