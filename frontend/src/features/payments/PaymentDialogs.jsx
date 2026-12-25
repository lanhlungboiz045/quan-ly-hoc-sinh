import { checkField, rules } from "../../../../shared/validation.js";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Dialog from "../../components/Dialog.jsx";
import MoneyInput from "../../components/MoneyInput.jsx";
import { formatDate, formatMoney, formatMonth, getToday } from "../../lib/clock.js";
import { printDocument } from "../../lib/print.js";
import { remainingOf } from "./paymentState.js";

export function GenerateDialog({ classes, defaultClassId, defaultMonth, busy, onClose, onSubmit }) {
  const [classId, setClassId] = useState(defaultClassId || String(classes[0]?.id || ""));
  const [month, setMonth] = useState(defaultMonth);
  const selected = classes.find((item) => String(item.id) === String(classId));
  const hasFee = Boolean(selected?.monthly_fee_vnd);

  return (
    <Dialog
      title="Tạo hoá đơn tháng"
      description="Mỗi học sinh đang theo học được tạo một hoá đơn theo học phí tháng của lớp. Hoá đơn đã có được giữ nguyên."
      initialFocusSelector="select"
      busy={busy}
      onClose={onClose}
      className="assignment-dialog"
    >
      <form onSubmit={(event) => { event.preventDefault(); onSubmit({ classId, month }); }}>
        <div className="form-grid">
          <label>
            Lớp
            <select required value={classId} onChange={(event) => setClassId(event.target.value)}>
              {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label>
            Tháng
            <input required type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
          </label>
        </div>
        <p className="muted form-hint">
          {selected
            ? `Học phí ${formatMoney(selected.monthly_fee_vnd)} mỗi học sinh.`
            : "Chọn lớp để xem học phí."}
          {selected && !hasFee ? " Lớp chưa khai báo học phí nên không tạo được hoá đơn." : ""}
        </p>
        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>Hủy</button>
          <button disabled={busy || !classId || !hasFee}>{busy ? "Đang tạo…" : "Tạo hoá đơn"}</button>
        </div>
      </form>
    </Dialog>
  );
}

export function CollectDialog({ payment, busy, onClose, onSubmit }) {
  const remaining = remainingOf(payment);
  const [amount, setAmount] = useState(remaining);
  const [paidAt, setPaidAt] = useState(() => getToday());
  const [note, setNote] = useState(payment.note || "");
  const parsed = amount;
  const after = Math.min(Number(payment.due_amount_vnd), Number(payment.paid_amount_vnd) + parsed);
  const valid = Number.isSafeInteger(parsed) && parsed > 0 && parsed <= remaining;
  const dateError = checkField({ ...rules.payments.paid_at, required: true }, paidAt).error;

  return (
    <Dialog
      title={`Thu tiền · ${payment.full_name}`}
      description={`${payment.class_name}, tháng ${formatMonth(payment.billing_month)}. Còn nợ ${formatMoney(remaining)}.`}
      initialFocusSelector="#collect-amount"
      busy={busy}
      onClose={onClose}
      className="assignment-dialog"
    >
      <form onSubmit={(event) => { event.preventDefault(); onSubmit({ amount: parsed, paidAt, note }); }}>
        <div className="form-grid">
          <label>
            Số tiền thu lần này (VND)
            <MoneyInput
              id="collect-amount"
              value={amount}
              min={1}
              max={remaining}
              required
              ariaDescribedby="collect-amount-hint"
              onChange={setAmount}
            />
          </label>
          <label>
            Ngày thu
            <input
              type="date"
              value={paidAt}
              max={getToday()}
              aria-invalid={dateError ? true : undefined}
              aria-describedby={dateError ? "collect-date-error" : undefined}
              onChange={(event) => setPaidAt(event.target.value)}
            />
            {dateError && <span className="field-error" id="collect-date-error">{dateError}</span>}
          </label>
          <label>
            Ghi chú
            <input value={note} maxLength={rules.payments.note.max} onChange={(event) => setNote(event.target.value)} placeholder="Ví dụ: phụ huynh đóng lần 1" />
          </label>
        </div>
        <p className={`muted form-hint${valid ? "" : " field-error"}`} id="collect-amount-hint" aria-live="polite">
          {!valid
            ? parsed > remaining
              ? `Số tiền không được vượt quá ${formatMoney(remaining)}.`
              : "Nhập số tiền lớn hơn 0 và không vượt quá số còn nợ."
            : null}
          {valid && (
            <>
          Sau khi thu: {formatMoney(after)} / {formatMoney(payment.due_amount_vnd)} ·{" "}
          {after >= Number(payment.due_amount_vnd) ? "đã đủ" : `còn ${formatMoney(Number(payment.due_amount_vnd) - after)}`}
            </>
          )}
        </p>
        <div className="modal-actions">
          <button type="button" className="plain-button" disabled={busy} onClick={onClose}>Hủy</button>
          <button disabled={busy || !valid || Boolean(dateError)}>{busy ? "Đang lưu…" : `Thu ${formatMoney(parsed)}`}</button>
        </div>
      </form>
    </Dialog>
  );
}

export function ReceiptDialog({ payment, onClose }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!payment) return null;

  return createPortal(
    <div className="receipt-overlay">
      <div className="receipt-sheet" role="dialog" aria-modal="true" aria-label="Phiếu thu học phí">
        <p className="receipt-eyebrow">EduCore</p>
        <h2>Phiếu thu học phí</h2>
        <dl className="receipt-lines">
          <div><dt>Học sinh</dt><dd>{payment.full_name}</dd></div>
          <div><dt>Lớp</dt><dd>{payment.class_name}</dd></div>
          <div><dt>Tháng</dt><dd>{formatMonth(payment.billing_month)}</dd></div>
          <div><dt>Học phí</dt><dd>{formatMoney(payment.due_amount_vnd)}</dd></div>
          <div><dt>Đã thu</dt><dd>{formatMoney(payment.paid_amount_vnd)}</dd></div>
          <div className="receipt-balance"><dt>Còn nợ</dt><dd>{formatMoney(remainingOf(payment))}</dd></div>
          <div><dt>Ngày thu</dt><dd>{payment.paid_at ? formatDate(payment.paid_at) : "—"}</dd></div>
        </dl>
        <div className="receipt-signatures">
          <p>Người nộp</p>
          <p>Người thu</p>
        </div>
      </div>
      <div className="receipt-actions">
        <button type="button" className="plain-button" onClick={onClose}>Đóng</button>
        <button type="button" onClick={() => printDocument("receipt")}>In phiếu</button>
      </div>
    </div>,
    document.body,
  );
}
