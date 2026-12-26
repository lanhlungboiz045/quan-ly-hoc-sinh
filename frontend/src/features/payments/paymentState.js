const amountOf = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

export function remainingOf(row) {
  return Math.max(0, amountOf(row?.due_amount_vnd) - amountOf(row?.paid_amount_vnd));
}

export function summarize(rows = []) {
  return rows.reduce(
    (totals, row) => ({
      due: totals.due + amountOf(row.due_amount_vnd),
      paid: totals.paid + amountOf(row.paid_amount_vnd),
      remaining: totals.remaining + remainingOf(row),
    }),
    { due: 0, paid: 0, remaining: 0 },
  );
}

export function parseAmount(value) {
  const amount = Number(String(value).replace(/[^\d]/g, "")) || 0;
  return Number.isSafeInteger(amount) ? Math.max(0, amount) : 0;
}

// Thu thêm một khoản: không vượt quá số còn nợ, trạng thái suy ra từ số đã thu.
export function applyCollection(row, amount) {
  const due = amountOf(row?.due_amount_vnd);
  const paid = Math.min(due, amountOf(row?.paid_amount_vnd) + Math.max(0, Math.round(amountOf(amount))));
  const status = paid <= 0 ? "UNPAID" : paid >= due ? "PAID" : "PARTIAL";
  return { ...row, paid_amount_vnd: paid, status };
}

export function paymentPayload(row, { amount, paidAt, note }) {
  const next = applyCollection(row, amount);
  return {
    enrollment_id: row.enrollment_id,
    billing_month: row.billing_month,
    due_amount_vnd: row.due_amount_vnd,
    paid_amount_vnd: next.paid_amount_vnd,
    // Máy chủ so với số đang lưu; lệch nghĩa là đã có người thu trước.
    previous_paid_amount_vnd: amountOf(row.paid_amount_vnd),
    paid_at: next.paid_amount_vnd > 0 ? paidAt : "",
    note: note || "",
  };
}
