import { useEffect, useRef } from "react";
import { formatTime } from "../../lib/clock.js";
import { formatShortDay, formatWeekday } from "../../lib/format.js";

const title = "Buổi nghỉ cần xử lý";

// Mỗi việc xong thì nút của việc đó đổi thành chữ; xong cả hai thì máy chủ thôi trả buổi này.
function RowActions({ row, busy, onPress, onNotified, onMakeup, onSkipMakeup }) {
  const infoId = `cancellation-${row.id}`;
  const button = (label, action, toNextRow = false) => (
    <button
      type="button"
      className="plain-button"
      aria-describedby={infoId}
      disabled={busy}
      onClick={(event) => onPress(event, () => action(row), toNextRow)}
    >
      {label}
    </button>
  );
  const done = (label) => <span className="session-status is-done">{label}</span>;
  const makeupDay = row.makeup && formatShortDay(row.makeup.starts_at);
  return (
    <div className="cancellation-actions">
      {row.cancel_notified ? done("✓ Đã báo phụ huynh") : button("Đã báo phụ huynh", onNotified, true)}
      {row.makeup && !row.makeup.cancelled && done(`✓ Bù ${makeupDay}`)}
      {/* Không nhắc xếp bù ở dòng này: còn việc thì chính buổi bù đó có dòng riêng. */}
      {row.makeup?.cancelled && <span className="session-status">{`Buổi bù ${makeupDay} cũng nghỉ`}</span>}
      {!row.makeup && row.makeup_skipped && done("✓ Không cần bù")}
      {!row.makeup && !row.makeup_skipped && (
        <>
          {button("Xếp buổi bù", onMakeup)}
          {button("Không cần bù", onSkipMakeup)}
        </>
      )}
    </div>
  );
}

/**
 * fallbackRef: nơi nhận tiêu điểm khi buổi cuối cùng xong và cả mục này biến mất.
 * paused: biểu mẫu xếp bù đang mở và tự giữ tiêu điểm của nó.
 */
export default function CancellationList({ rows, busy, paused, fallbackRef, onNotified, onMakeup, onSkipMakeup }) {
  const headingRef = useRef(null);
  // Nút vừa bấm và các dòng nên nhận tiêu điểm sau đó, theo thứ tự ưu tiên.
  const pressed = useRef(null);

  // toNextRow: gọi phụ huynh lần lượt từng lớp như danh sách vắng, nên sang dòng kế tiếp trước.
  function press(event, action, toNextRow) {
    // Nút khác có thể trượt vào chỗ vừa bấm: bỏ qua cú thứ hai của bấm đúp.
    if (event.detail > 1) return;
    const button = event.currentTarget;
    const item = button.closest("li");
    const others = [item.nextElementSibling, item.previousElementSibling];
    pressed.current = { button, items: toNextRow ? [...others, item] : [item, ...others] };
    action();
  }

  // Các nút bị khóa trong lúc gửi nên trình duyệt bỏ tiêu điểm: chờ xong, và đóng biểu mẫu, mới đặt lại.
  useEffect(() => {
    if (busy || paused || !pressed.current) return;
    const { button, items } = pressed.current;
    pressed.current = null;
    // Người dùng đã sang chỗ khác trong lúc chờ thì không kéo về.
    if (![document.body, button].includes(document.activeElement)) return;
    // Nút vẫn còn nghĩa là chưa làm được: ở lại đó để thử lại.
    const target = button.isConnected ? button : items.find((item) => item?.isConnected)?.querySelector("button");
    (target || headingRef.current || fallbackRef.current)?.focus();
  }, [busy, paused, fallbackRef]);

  if (!rows.length) return null;
  return (
    <section className="today-section">
      <div className="today-heading">
        <h2 ref={headingRef} tabIndex={-1}>{title}</h2>
        <span className="muted">{rows.length} buổi</span>
      </div>
      <ul
        className="session-list cancellation-list"
        aria-label={title}
        // Giữ phím Enter không được làm luôn việc của nút vừa nhận tiêu điểm.
        onKeyDown={(event) => {
          if (event.repeat && event.key === "Enter") event.preventDefault();
        }}
      >
        {rows.map((row) => (
          <li key={row.id}>
            <span className="session-class" id={`cancellation-${row.id}`}>
              <strong>{row.class_name}</strong>{" "}
              <small>{`${formatWeekday(row.starts_at)} ${formatShortDay(row.starts_at)} ${formatTime(row.starts_at)}`}</small>{" "}
              {row.cancelled_by_name && <small>{`${row.cancelled_by_name} báo nghỉ`}</small>}
            </span>
            <RowActions row={row} busy={busy} onPress={press} onNotified={onNotified} onMakeup={onMakeup} onSkipMakeup={onSkipMakeup} />
          </li>
        ))}
      </ul>
    </section>
  );
}
