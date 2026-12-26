import Dialog from "./Dialog.jsx";

export default function ConfirmDialog({ title, description, confirmLabel = "Xóa", busyLabel = "Đang xóa…", busy, onCancel, onConfirm, children }) {
  return <Dialog title={title} description={description} initialFocusSelector=".modal-actions .plain-button" busy={busy} onClose={onCancel} className="confirm-dialog">{children}<div className="modal-actions"><button type="button" className="plain-button" disabled={busy} onClick={onCancel}>Hủy</button><button type="button" className="danger-button" disabled={busy} onClick={onConfirm}>{busy ? busyLabel : confirmLabel}</button></div></Dialog>;
}
