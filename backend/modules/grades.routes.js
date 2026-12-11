import express from "express";
import { isValidDate } from "../dates.js";
import { requireAdmin } from "../auth.js";
import { intId, requiredString, wrap } from "../http.js";

function validateGrade(body) {
  if (!Number.isFinite(body.score) || !Number.isFinite(body.max_score) || body.max_score <= 0 || body.score < 0 || body.score > body.max_score) throw new Error("Điểm phải nằm trong khoảng từ 0 đến điểm tối đa.");
  requiredString(body.title, "Tên bài đánh giá");
  requiredString(body.assessed_at, "Ngày đánh giá");
  if (!isValidDate(body.assessed_at)) throw new Error("Ngày đánh giá phải theo định dạng YYYY-MM-DD.");
  if (!Number.isInteger(intId(body.enrollment_id))) throw new Error("Đợt ghi danh không hợp lệ.");
}

export function createGradesRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, (req, res) => res.json(store.listGrades({ enrollmentId: req.query.enrollmentId ? intId(req.query.enrollmentId) : undefined })));
  const saveGrade = wrap((req, res) => {
    validateGrade(req.body || {});
    const row = store.saveGrade(req.params.id ? intId(req.params.id) : undefined, req.body);
    if (!row) return res.status(404).json({ error: "Không tìm thấy điểm đánh giá." });
    res.status(req.params.id ? 200 : 201).json(row);
  });
  router.post("/", requireAdmin, saveGrade);
  router.patch("/:id", requireAdmin, saveGrade);
  router.delete("/:id", requireAdmin, wrap((req, res) => store.deleteGrade(intId(req.params.id)) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy điểm đánh giá." })));
  return router;
}
