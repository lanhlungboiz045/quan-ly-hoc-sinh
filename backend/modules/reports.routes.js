import express from "express";
import { requireAdmin } from "../auth.js";
import { wrap } from "../http.js";

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

export function createReportsRouter(db, store) {
  const router = express.Router();
  router.get("/overview", requireAdmin, wrap((req, res) => {
    const month = String(req.query.month || "");
    if (!monthPattern.test(month)) return res.status(400).json({ error: "Tháng báo cáo phải theo định dạng YYYY-MM." });
    res.json(store.reportOverview(month));
  }));
  router.get("/trends", requireAdmin, wrap((req, res) => {
    const month = String(req.query.month || "");
    if (!monthPattern.test(month)) return res.status(400).json({ error: "Tháng báo cáo phải theo định dạng YYYY-MM." });
    res.json(store.reportTrends(month));
  }));
  return router;
}
