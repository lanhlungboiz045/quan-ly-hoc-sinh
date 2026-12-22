import express from "express";
import { isValidDate } from "../dates.js";
import { requireAdmin } from "../auth.js";
import { badRequest, optionalIntId, requireIntId, validateMoney, wrap } from "../http.js";

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

function validateOptionalDate(value, label) {
  if (value === undefined || value === null || value === "") return;
  if (!isValidDate(value)) throw badRequest(`${label} phải theo định dạng YYYY-MM-DD.`);
}

function validatePayment(body) {
  requireIntId(body.enrollment_id, "Đợt ghi danh");
  if (!monthPattern.test(body.billing_month || "")) throw badRequest("Tháng học phí phải theo định dạng YYYY-MM.");
  validateMoney(body.due_amount_vnd);
  validateMoney(body.paid_amount_vnd);
  validateOptionalDate(body.paid_at, "Ngày thu");
  if (body.paid_amount_vnd > body.due_amount_vnd) throw badRequest("Số tiền đã thu không thể lớn hơn số tiền đến hạn.");
}

export function createPaymentsRouter(db, store) {
  const router = express.Router();
  router.use(requireAdmin);
  router.get("/", wrap(async (req, res) => {
    const month = req.query.month === undefined || req.query.month === "" ? undefined : String(req.query.month);
    if (month !== undefined && !monthPattern.test(month)) throw badRequest("Tháng học phí phải theo định dạng YYYY-MM.");
    res.json(await store.listPayments({
      enrollmentId: optionalIntId(req.query.enrollmentId, "Đợt ghi danh"),
      classId: optionalIntId(req.query.classId, "Lớp học"),
      month,
    }));
  }));
  router.post("/generate", wrap(async (req, res) => {
    const classId = requireIntId(req.body?.class_id, "Lớp học");
    const billingMonth = String(req.body?.billing_month || "");
    if (!monthPattern.test(billingMonth)) throw badRequest("Tháng học phí phải theo định dạng YYYY-MM.");
    res.status(201).json(await store.generateMonthlyInvoices(classId, billingMonth));
  }));
  const savePayment = wrap(async (req, res) => {
    const id = req.params.id === undefined ? undefined : requireIntId(req.params.id, "Khoản học phí");
    validatePayment(req.body || {});
    const row = await store.savePayment(id, req.body);
    if (!row) return res.status(404).json({ error: "Không tìm thấy khoản học phí." });
    res.status(id ? 200 : 201).json(row);
  });
  router.post("/", savePayment);
  router.patch("/:id", savePayment);
  router.delete("/:id", wrap(async (req, res) => await store.deletePayment(requireIntId(req.params.id, "Khoản học phí")) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy khoản học phí." })));
  return router;
}
