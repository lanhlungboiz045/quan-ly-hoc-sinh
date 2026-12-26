import assert from "node:assert/strict";
import { test } from "node:test";
import { applyCollection, parseAmount, paymentPayload, remainingOf, summarize } from "../src/features/payments/paymentState.js";

const rows = [
  { id: 1, enrollment_id: 11, billing_month: "2026-12", due_amount_vnd: 500000, paid_amount_vnd: 0, status: "UNPAID" },
  { id: 2, enrollment_id: 12, billing_month: "2026-12", due_amount_vnd: 500000, paid_amount_vnd: 200000, status: "PARTIAL" },
  { id: 3, enrollment_id: 13, billing_month: "2026-12", due_amount_vnd: 400000, paid_amount_vnd: 400000, status: "PAID" },
];

test("remainingOf never goes negative", () => {
  assert.equal(remainingOf(rows[0]), 500000);
  assert.equal(remainingOf(rows[1]), 300000);
  assert.equal(remainingOf(rows[2]), 0);
  assert.equal(remainingOf({ due_amount_vnd: 100, paid_amount_vnd: 300 }), 0);
});

test("summarize totals due, paid and outstanding", () => {
  assert.deepEqual(summarize(rows), { due: 1400000, paid: 600000, remaining: 800000 });
  assert.deepEqual(summarize([]), { due: 0, paid: 0, remaining: 0 });
});

test("parseAmount strips formatting and guards invalid input", () => {
  assert.equal(parseAmount("500.000"), 500000);
  assert.equal(parseAmount(" 1 200 000 đ "), 1200000);
  assert.equal(parseAmount(""), 0);
  assert.equal(parseAmount("abc"), 0);
  assert.equal(parseAmount("-50000"), 50000);
  assert.equal(parseAmount("9007199254740992"), 0);
});

test("applyCollection caps at the due amount and derives status", () => {
  assert.deepEqual(applyCollection(rows[0], 200000), { ...rows[0], paid_amount_vnd: 200000, status: "PARTIAL" });
  assert.equal(applyCollection(rows[1], 300000).status, "PAID");
  assert.equal(applyCollection(rows[1], 999999).paid_amount_vnd, 500000);
  assert.equal(applyCollection(rows[0], 0).status, "UNPAID");
});

test("paymentPayload keeps the invoice identity and stamps the paid date", () => {
  const payload = paymentPayload(rows[1], { amount: 300000, paidAt: "2026-12-06", note: "Đóng nốt" });
  assert.deepEqual(payload, {
    enrollment_id: 12,
    billing_month: "2026-12",
    due_amount_vnd: 500000,
    paid_amount_vnd: 500000,
    previous_paid_amount_vnd: 200000,
    paid_at: "2026-12-06",
    note: "Đóng nốt",
  });
});
