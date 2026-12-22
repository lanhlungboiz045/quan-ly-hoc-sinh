import express from "express";
import { requireAdmin } from "../auth.js";
import { badRequest, gradeLevel, requireIntId, requiredString, validateMoney, wrap } from "../http.js";

export function createClassesRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listClasses({ includeInactive: true }))));
  router.post("/", requireAdmin, wrap(async (req, res) => {
    const name = requiredString(req.body?.name, "Tên lớp");
    const monthlyFeeVnd = req.body?.monthly_fee_vnd ?? 0;
    validateMoney(monthlyFeeVnd);
    res.status(201).json(await store.createClass({ name, description: req.body.description, monthlyFeeVnd, gradeLevel: gradeLevel(req.body?.grade_level) }));
  }));
  router.patch("/:id", requireAdmin, wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Lớp học");
    const monthlyFeeVnd = req.body?.monthly_fee_vnd ?? 0;
    validateMoney(monthlyFeeVnd);
    const row = await store.updateClass(id, {
      name: requiredString(req.body?.name, "Tên lớp"),
      description: req.body.description,
      monthlyFeeVnd,
      gradeLevel: req.body?.grade_level === undefined ? undefined : gradeLevel(req.body.grade_level),
      isActive: req.body.is_active !== false,
    });
    if (!row) return res.status(404).json({ error: "Không tìm thấy lớp học." });
    res.json(row);
  }));
  router.put("/:id/teachers", requireAdmin, wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Lớp học");
    if (!Array.isArray(req.body?.teacher_ids)) throw badRequest("Danh sách giáo viên không hợp lệ.");
    res.json({ teacher_ids: await store.assignTeachers(id, req.body.teacher_ids) });
  }));
  return router;
}
