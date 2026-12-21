import express from "express";
import { requireAdmin } from "../auth.js";
import { badRequest, intId, requiredString, wrap } from "../http.js";

export function createEnrollmentsRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listEnrollments({
    classId: req.query.classId ? intId(req.query.classId) : undefined,
    studentId: req.query.studentId ? intId(req.query.studentId) : undefined,
  }))));
  router.post("/", requireAdmin, wrap(async (req, res) => {
    const classId = intId(req.body?.class_id);
    const joinedOn = requiredString(req.body?.joined_on, "Ngày nhập học");
    if (!Number.isInteger(classId) || !/^\d{4}-\d{2}-\d{2}$/.test(joinedOn)) throw badRequest("Thông tin xếp lớp không hợp lệ.");
    if (Array.isArray(req.body?.student_ids)) {
      const studentIds = req.body.student_ids.map(intId);
      if (!studentIds.length || studentIds.some((id) => !Number.isInteger(id))) throw badRequest("Chọn ít nhất một học sinh hợp lệ.");
      res.status(201).json(await store.createEnrollments({ classId, studentIds, joinedOn }));
      return;
    }
    const studentId = intId(req.body?.student_id);
    if (!Number.isInteger(studentId)) throw badRequest("Thông tin xếp lớp không hợp lệ.");
    res.status(201).json(await store.createEnrollment({ classId, studentId, joinedOn }));
  }));
  router.post("/:id/leave", requireAdmin, wrap(async (req, res) => {
    const leftOn = requiredString(req.body?.left_on, "Ngày rút lớp");
    const row = await store.leaveEnrollment(intId(req.params.id), leftOn);
    if (!row) return res.status(404).json({ error: "Không tìm thấy đợt ghi danh đang hoạt động." });
    res.json(row);
  }));
  return router;
}
