import { useState } from "react";
import { Link } from "react-router-dom";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import Dialog from "../../components/Dialog.jsx";
import { formatTime } from "../../lib/clock.js";
import { formatDay, formatLongDay, formatShortDay } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";
import { useSession } from "../../lib/session.js";
import { MakeupFor, SessionStatus } from "./WeekGrid.jsx";

function CancelledStatus({ session, makeupPath }) {
  const { cancelled_by_name: reporter, makeup } = session;
  const makeupTime = makeup && `ngày ${formatShortDay(makeup.starts_at)} lúc ${formatTime(makeup.starts_at)}`;
  return (
    <>
      <span className="week-status">
        {reporter ? `Nghỉ · ${reporter} báo` : "Nghỉ"}
        <MakeupFor session={session} />
      </span>
      <p>{session.cancel_notified ? "Đã báo phụ huynh" : "Chưa báo phụ huynh"}</p>
      {makeup ? (
        <>
          <p>
            {/* Thay mục lịch sử của buổi nghỉ: Quay lại về tuần đang xem, không mở lại hộp thoại này. */}
            <Link to={makeupPath} replace>
              {makeup.cancelled ? `Buổi bù ${makeupTime} cũng nghỉ` : `Bù ${makeupTime}`}
            </Link>
          </p>
          <p className="muted">Muốn hoàn tác hay xóa, hãy xóa buổi bù trước.</p>
        </>
      ) : (
        <p>{session.makeup_skipped ? "Không cần bù" : <span className="week-status is-warning">Chưa xếp bù</span>}</p>
      )}
    </>
  );
}

function CancelledActions({ session, busy, actions, onAsk }) {
  return (
    <>
      <button type="button" className="plain-button" disabled={busy} onClick={() => onAsk("restore")}>
        Hoàn tác báo nghỉ
      </button>
      <button
        type="button"
        className="plain-button"
        disabled={busy}
        onClick={() => actions.skipMakeup(session, !session.makeup_skipped)}
      >
        {session.makeup_skipped ? "Cần dạy bù" : "Không cần bù"}
      </button>
      <button type="button" disabled={busy} onClick={() => actions.makeup(session)}>
        Xếp buổi bù
      </button>
    </>
  );
}

function PlannedActions({ session, today, admin, busy, actions, onAsk }) {
  const marked = session.record_count > 0;
  // Chưa đến ngày học thì chỉ xem được danh sách, chưa điểm danh được.
  const upcoming = session.starts_at.slice(0, 10) > today;
  return (
    <>
      {!marked && (
        <button type="button" className="plain-button" disabled={busy} onClick={() => onAsk("cancel")}>
          Báo nghỉ
        </button>
      )}
      {marked && admin && (
        <button type="button" className="plain-button" disabled={busy} onClick={() => onAsk("clear")}>
          Xóa điểm danh buổi này
        </button>
      )}
      <button type="button" className="plain-button" disabled={busy} onClick={() => actions.edit(session)}>
        Sửa
      </button>
      <Link className={upcoming ? "session-action" : "session-action is-primary"} to={toPath("attendance", { session: session.id })}>
        {upcoming ? "Xem buổi" : "Điểm danh"}
      </Link>
    </>
  );
}

function CancelQuestion({ name, busy, onCancel, onConfirm }) {
  const [makeupSkipped, setMakeupSkipped] = useState(false);
  return (
    <ConfirmDialog
      title="Báo nghỉ buổi học?"
      description={`${name} sẽ được ghi là nghỉ và không điểm danh được.`}
      confirmLabel="Báo nghỉ buổi này"
      busyLabel="Đang báo nghỉ…"
      busy={busy}
      onCancel={onCancel}
      onConfirm={() => onConfirm(makeupSkipped)}
    >
      <label className="session-check">
        <input
          type="checkbox"
          checked={makeupSkipped}
          disabled={busy}
          onChange={(event) => setMakeupSkipped(event.target.checked)}
        />
        Không cần dạy bù (ví dụ ngày lễ)
      </label>
    </ConfirmDialog>
  );
}

/** makeupPath: đường dẫn mở buổi bù của buổi này, chỉ cần khi đã có buổi bù. */
export default function SessionDialog({ session, today, busy, makeupPath, onClose, actions }) {
  const admin = useSession().user.role === "ADMIN";
  // Câu đang hỏi lại: "remove", "cancel", "restore" hoặc "clear".
  const [asking, setAsking] = useState(null);
  // Xong việc, kể cả khi máy chủ từ chối: bỏ câu hỏi để hiện trạng thái mới của buổi học.
  // Mất mạng (lỗi không có status) thì giữ câu hỏi và ô đã đánh dấu để thử lại.
  async function answer(running) {
    const error = await running;
    if (!error || error.status) setAsking(null);
  }

  const time = formatTime(session.starts_at);
  const name = `Buổi ${session.class_name} lúc ${time} ngày ${formatDay(session.starts_at)}`;
  const question = { busy, onCancel: () => setAsking(null) };
  const Actions = session.cancelled ? CancelledActions : PlannedActions;
  return (
    <>
      <Dialog
        title={session.class_name}
        description={`${formatLongDay(session.starts_at)}, ${time} – ${formatTime(session.ends_at)}`}
        busy={busy}
        onClose={onClose}
        className="session-dialog"
      >
        {session.cancelled ? (
          <CancelledStatus session={session} makeupPath={makeupPath} />
        ) : (
          <SessionStatus session={session} today={today} />
        )}
        {session.location && <p>{`Địa điểm: ${session.location}`}</p>}
        {session.notes && <p className="session-notes">{`Ghi chú: ${session.notes}`}</p>}
        {!session.cancelled && session.record_count > 0 && !admin && (
          <p className="muted">
            Buổi đã có điểm danh nên không báo nghỉ được. Nếu điểm danh nhầm buổi, hãy nhờ quản lý xóa điểm danh.
          </p>
        )}
        {/* Đã có buổi bù thì máy chủ từ chối mọi việc khác với buổi nghỉ. */}
        {!session.makeup && (
          <div className="modal-actions">
            <button type="button" className="text-action danger-text" disabled={busy} onClick={() => setAsking("remove")}>
              Xóa
            </button>
            <Actions session={session} today={today} admin={admin} busy={busy} actions={actions} onAsk={setAsking} />
          </div>
        )}
      </Dialog>
      {asking === "remove" && (
        <ConfirmDialog
          {...question}
          title="Xóa buổi học?"
          description={`${name} sẽ bị xóa và không thể khôi phục.${session.cancelled && !session.cancel_notified ? " Phụ huynh chưa được báo nghỉ buổi này." : ""}`}
          onConfirm={() => answer(actions.remove(session))}
        />
      )}
      {asking === "cancel" && (
        <CancelQuestion
          {...question}
          name={name}
          onConfirm={(makeupSkipped) => answer(actions.cancel(session, makeupSkipped))}
        />
      )}
      {asking === "restore" && (
        <ConfirmDialog
          {...question}
          title="Hoàn tác báo nghỉ?"
          description={`${name} sẽ trở lại lịch học.${session.cancel_notified ? ` Phụ huynh đã được báo nghỉ, hãy ${admin ? "" : "nhờ quản lý "}báo lại cho họ.` : ""}`}
          confirmLabel="Hoàn tác báo nghỉ"
          busyLabel="Đang hoàn tác…"
          onConfirm={() => answer(actions.restore(session))}
        />
      )}
      {asking === "clear" && (
        <ConfirmDialog
          {...question}
          title="Xóa điểm danh buổi này?"
          description={`${session.record_count} lượt điểm danh của buổi này sẽ bị xóa và không thể khôi phục. Dấu "Đã báo" của các em vắng cũng mất.`}
          confirmLabel="Xóa điểm danh"
          onConfirm={() => answer(actions.clearAttendance(session))}
        />
      )}
    </>
  );
}
