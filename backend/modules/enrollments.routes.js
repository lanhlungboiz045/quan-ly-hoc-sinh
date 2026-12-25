import express from "express";
import { requireAdmin } from "../auth.js";
import { isValidDate } from "../dates.js";
import { highlightValue } from "../studentPayload.js";
import { badRequest, intId, optionalIntId, requireIntId, requiredString, wrap } from "../http.js";

export function createEnrollmentsRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listEnrollments({
    classId: optionalIntId(req.query.classId, "Lớp học"),
    studentId: optionalIntId(req.query.studentId, "Học sinh"),
  }))));
  router.post("/", requireAdmin, wrap(async (req, res) => {
    const classId = requireIntId(req.body?.class_id, "Lớp học");
    const joinedOn = requiredString(req.body?.joined_on, "Ngày nhập học");
    if (!isValidDate(joinedOn)) throw badRequest("Ngày nhập học không hợp lệ.");
    if (Array.isArray(req.body?.student_ids)) {
      const studentIds = req.body.student_ids.map(intId);
      if (!studentIds.length || studentIds.some((id) => !Number.isInteger(id))) throw badRequest("Chọn ít nhất một học sinh hợp lệ.");
      res.status(201).json(await store.createEnrollments({ classId, studentIds, joinedOn }));
      return;
    }
    const studentId = requireIntId(req.body?.student_id, "Học sinh");
    res.status(201).json(await store.createEnrollment({ classId, studentId, joinedOn }));
  }));
  router.patch("/:id", requireAdmin, wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Đợt ghi danh");
    const row = await store.setEnrollmentHighlight(id, highlightValue(req.body?.highlight));
    if (!row) return res.status(404).json({ error: "Không tìm thấy đợt ghi danh." });
    res.json(row);
  }));
  router.post("/:id/leave", requireAdmin, wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Đợt ghi danh");
    const leftOn = requiredString(req.body?.left_on, "Ngày rút lớp");
    const row = await store.leaveEnrollment(id, leftOn);
    if (!row) return res.status(404).json({ error: "Không tìm thấy đợt ghi danh đang hoạt động." });
    res.json(row);
  }));
  return router;
}
