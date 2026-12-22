import express from "express";
import { isValidDate } from "../dates.js";
import { requireAdmin } from "../auth.js";
import { badRequest, optionalIntId, requireIntId, requiredString, wrap } from "../http.js";

function validateGrade(body) {
  if (!Number.isFinite(body.score) || !Number.isFinite(body.max_score) || body.max_score <= 0 || body.score < 0 || body.score > body.max_score) throw badRequest("Điểm phải nằm trong khoảng từ 0 đến điểm tối đa.");
  requiredString(body.title, "Tên bài đánh giá");
  requiredString(body.assessed_at, "Ngày đánh giá");
  if (!isValidDate(body.assessed_at)) throw badRequest("Ngày đánh giá phải theo định dạng YYYY-MM-DD.");
  requireIntId(body.enrollment_id, "Đợt ghi danh");
}

export function createGradesRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listGrades({ enrollmentId: optionalIntId(req.query.enrollmentId, "Đợt ghi danh") }))));
  const saveGrade = wrap(async (req, res) => {
    const id = req.params.id === undefined ? undefined : requireIntId(req.params.id, "Điểm đánh giá");
    validateGrade(req.body || {});
    const row = await store.saveGrade(id, req.body);
    if (!row) return res.status(404).json({ error: "Không tìm thấy điểm đánh giá." });
    res.status(id ? 200 : 201).json(row);
  });
  router.post("/", requireAdmin, saveGrade);
  router.patch("/:id", requireAdmin, saveGrade);
  router.delete("/:id", requireAdmin, wrap(async (req, res) => await store.deleteGrade(requireIntId(req.params.id, "Điểm đánh giá")) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy điểm đánh giá." })));
  return router;
}
