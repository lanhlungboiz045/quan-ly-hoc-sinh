import express from "express";
import { isValidMonth } from "../../shared/validation.js";
import { requireAdmin } from "../auth.js";
import { badRequest, optionalIntId, requireIntId, validated, wrap } from "../http.js";

export function createPaymentsRouter(db, store) {
  const router = express.Router();
  router.use(requireAdmin);
  router.get("/", wrap(async (req, res) => {
    const month = req.query.month === undefined || req.query.month === "" ? undefined : String(req.query.month);
    if (month !== undefined && !isValidMonth(month)) throw badRequest("Tháng học phí phải theo định dạng YYYY-MM.");
    res.json(await store.listPayments({
      enrollmentId: optionalIntId(req.query.enrollmentId, "Đợt ghi danh"),
      classId: optionalIntId(req.query.classId, "Lớp học"),
      month,
    }));
  }));
  router.post("/generate", wrap(async (req, res) => {
    const classId = requireIntId(req.body?.class_id, "Lớp học");
    const billingMonth = String(req.body?.billing_month || "");
    if (!isValidMonth(billingMonth)) throw badRequest("Tháng học phí phải theo định dạng YYYY-MM.");
    res.status(201).json(await store.generateMonthlyInvoices(classId, billingMonth));
  }));
  const savePayment = wrap(async (req, res) => {
    const id = req.params.id === undefined ? undefined : requireIntId(req.params.id, "Khoản học phí");
    const data = validated("payments", req.body);
    const previousPaid = req.body.previous_paid_amount_vnd;
    // Trang mở từ trước bản cập nhật chưa gửi số này: từ chối còn hơn ghi đè khoản đã thu.
    if (id !== undefined && !(Number.isSafeInteger(previousPaid) && previousPaid >= 0)) {
      throw badRequest("Chưa rõ số tiền đã thu đang hiển thị. Hãy tải lại trang rồi thu lại.");
    }
    const row = await store.savePayment(id, data, previousPaid);
    if (!row) return res.status(404).json({ error: "Không tìm thấy khoản học phí." });
    res.status(id ? 200 : 201).json(row);
  });
  router.post("/", savePayment);
  router.patch("/:id", savePayment);
  router.delete("/:id", wrap(async (req, res) => await store.deletePayment(requireIntId(req.params.id, "Khoản học phí")) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy khoản học phí." })));
  return router;
}
