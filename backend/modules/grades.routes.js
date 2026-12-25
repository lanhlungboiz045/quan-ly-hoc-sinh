import express from "express";
import { requireAdmin } from "../auth.js";
import { optionalIntId, requireIntId, validated, wrap } from "../http.js";

export function createGradesRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listGrades({ enrollmentId: optionalIntId(req.query.enrollmentId, "Đợt ghi danh") }))));
  const saveGrade = wrap(async (req, res) => {
    const id = req.params.id === undefined ? undefined : requireIntId(req.params.id, "Điểm đánh giá");
    const row = await store.saveGrade(id, validated("grades", req.body));
    if (!row) return res.status(404).json({ error: "Không tìm thấy điểm đánh giá." });
    res.status(id ? 200 : 201).json(row);
  });
  router.post("/", requireAdmin, saveGrade);
  router.patch("/:id", requireAdmin, saveGrade);
  router.delete("/:id", requireAdmin, wrap(async (req, res) => await store.deleteGrade(requireIntId(req.params.id, "Điểm đánh giá")) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy điểm đánh giá." })));
  return router;
}
