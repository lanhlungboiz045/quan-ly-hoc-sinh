import { useState } from "react";
import { Link } from "react-router-dom";
import ConfirmDialog from "../../components/ConfirmDialog.jsx";
import Dialog from "../../components/Dialog.jsx";
import { formatTime } from "../../lib/clock.js";
import { formatDay, formatLongDay } from "../../lib/format.js";
import { toPath } from "../../lib/hashRoute.js";
import { SessionStatus } from "./WeekGrid.jsx";

export default function SessionDialog({ session, today, busy, onClose, actions }) {
  const [confirming, setConfirming] = useState(false);
  const time = formatTime(session.starts_at);
  return (
    <>
      <Dialog
        title={session.class_name}
        description={`${formatLongDay(session.starts_at)}, ${time} – ${formatTime(session.ends_at)}`}
        busy={busy}
        onClose={onClose}
        className="session-dialog"
      >
        <SessionStatus session={session} today={today} />
        {session.location && <p>{`Địa điểm: ${session.location}`}</p>}
        {session.notes && <p className="session-notes">{`Ghi chú: ${session.notes}`}</p>}
        <div className="modal-actions">
          <button type="button" className="text-action danger-text" disabled={busy} onClick={() => setConfirming(true)}>
            Xóa
          </button>
          {!session.cancelled && (
            <>
              <button type="button" className="plain-button" disabled={busy} onClick={() => actions.edit(session)}>
                Sửa
              </button>
              <Link className="session-action is-primary" to={toPath("attendance", { session: session.id })}>
                Điểm danh
              </Link>
            </>
          )}
        </div>
      </Dialog>
      {confirming && (
        <ConfirmDialog
          title="Xóa buổi học?"
          description={`Buổi ${session.class_name} lúc ${time} ngày ${formatDay(session.starts_at)} sẽ bị xóa và không thể khôi phục.`}
          busy={busy}
          onCancel={() => setConfirming(false)}
          onConfirm={() => actions.remove(session)}
        />
      )}
    </>
  );
}
