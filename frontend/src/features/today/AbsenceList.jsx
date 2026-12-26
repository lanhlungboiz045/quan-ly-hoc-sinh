import { useRef } from "react";
import { formatTime } from "../../lib/clock.js";
import { formatDay } from "../../lib/format.js";

const title = "Vắng cần báo phụ huynh";

export default function AbsenceList({ rows, onNotified }) {
  const headingRef = useRef(null);

  function report(event, row) {
    // Dòng sau trượt vào chỗ dòng vừa bấm: bỏ qua cú thứ hai của bấm đúp để không báo nhầm em khác.
    if (event.detail > 1) return;
    const item = event.currentTarget.closest("li");
    const neighbour = item.nextElementSibling || item.previousElementSibling;
    (neighbour?.querySelector("button") || headingRef.current).focus();
    onNotified(row);
  }

  return (
    <section className="today-section">
      <div className="today-heading">
        <h2 ref={headingRef} tabIndex={-1}>{title}</h2>
        {rows.length > 0 && <span className="muted">{rows.length} lượt vắng</span>}
      </div>
      {rows.length === 0 ? (
        <p className="muted">Không có em nào cần báo.</p>
      ) : (
        <ul className="session-list absence-list" aria-label={title}>
          {rows.map((row) => (
            <li key={row.id}>
              <span className="session-class">
                <strong>{row.full_name}</strong>
                <small id={`absence-${row.id}`}>{`${row.class_name} · ${formatDay(row.starts_at).slice(0, 5)} ${formatTime(row.starts_at)}`}</small>
              </span>
              <span className="absence-contact">
                {row.parent_name && <span>{`PH: ${row.parent_name}`}</span>}
                {row.contact_phone ? <span>{row.contact_phone}</span> : <span className="muted">Chưa có số</span>}
              </span>
              <button
                type="button"
                className="plain-button"
                aria-label={`Đã báo phụ huynh của ${row.full_name}`}
                aria-describedby={`absence-${row.id}`}
                // Tiêu điểm nhảy sang em kế tiếp: giữ phím Enter không được báo luôn cả danh sách.
                onKeyDown={(event) => {
                  if (event.repeat && event.key === "Enter") event.preventDefault();
                }}
                onClick={(event) => report(event, row)}
              >
                Đã báo
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
