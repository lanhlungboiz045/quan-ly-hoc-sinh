import express from "express";
import { isValidMonth } from "../../shared/validation.js";
import { requireAdmin } from "../auth.js";
import { wrap } from "../http.js";

export function createReportsRouter(db, store) {
  const router = express.Router();
  router.use(requireAdmin);
  router.get("/overview", wrap(async (req, res) => {
    const month = String(req.query.month || "");
    if (!isValidMonth(month)) return res.status(400).json({ error: "Tháng báo cáo phải theo định dạng YYYY-MM." });
    res.json(await store.reportOverview(month));
  }));
  router.get("/trends", wrap(async (req, res) => {
    const month = String(req.query.month || "");
    if (!isValidMonth(month)) return res.status(400).json({ error: "Tháng báo cáo phải theo định dạng YYYY-MM." });
    res.json(await store.reportTrends(month));
  }));
  return router;
}
