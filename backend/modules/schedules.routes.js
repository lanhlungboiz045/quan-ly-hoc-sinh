import express from "express";
import { toWallClock } from "../dates.js";
import { requireAssignedClass } from "../permissions.js";
import { intId, wrap } from "../http.js";

function scheduleTimes(body = {}) {
  const startsAt = toWallClock(body.starts_at);
  const endsAt = toWallClock(body.ends_at);
  if (!startsAt || !endsAt) throw new Error("Thời gian bắt đầu và kết thúc phải là ngày giờ hợp lệ.");
  if (endsAt <= startsAt) throw new Error("Thời gian kết thúc phải sau thời gian bắt đầu.");
  return { startsAt, endsAt };
}

export function createSchedulesRouter(db, store) {
  const router = express.Router();
  router.get("/", wrap((req, res) => {
    const classId = req.query.classId ? intId(req.query.classId) : undefined;
    if (classId && !Number.isInteger(classId)) return res.status(400).json({ error: "Lớp học không hợp lệ." });
    if (classId && !requireAssignedClass(db, req, res, classId)) return;
    res.json(store.listSchedules({ classId, teacherId: req.user.role === "TEACHER" ? req.user.id : undefined }));
  }));
  router.post("/", wrap((req, res) => {
    const classId = intId(req.body?.class_id);
    if (!Number.isInteger(classId)) return res.status(400).json({ error: "Lớp học không hợp lệ." });
    if (!requireAssignedClass(db, req, res, classId)) return;
    const { startsAt, endsAt } = scheduleTimes(req.body);
    res.status(201).json(store.createSchedule({ ...req.body, class_id: classId, starts_at: startsAt, ends_at: endsAt }, req.user.id));
  }));
  router.patch("/:id", wrap((req, res) => {
    const old = store.getSchedule(intId(req.params.id));
    if (!old) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    const classId = intId(req.body?.class_id);
    if (!Number.isInteger(classId)) return res.status(400).json({ error: "Lớp học không hợp lệ." });
    if (!requireAssignedClass(db, req, res, old.class_id) || !requireAssignedClass(db, req, res, classId)) return;
    const { startsAt, endsAt } = scheduleTimes(req.body);
    if (classId !== old.class_id && store.scheduleHasAttendance(old.id)) {
      return res.status(409).json({ error: "Buổi học đã có điểm danh. Hãy xoá điểm danh của buổi này trước khi chuyển sang lớp khác." });
    }
    res.json(store.updateSchedule(old.id, { ...req.body, class_id: classId, starts_at: startsAt, ends_at: endsAt }));
  }));
  router.delete("/:id", wrap((req, res) => {
    const schedule = store.getSchedule(intId(req.params.id));
    if (!schedule) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!requireAssignedClass(db, req, res, schedule.class_id)) return;
    if (store.scheduleHasAttendance(schedule.id)) return res.status(409).json({ error: "Buổi học đã có điểm danh. Hãy xoá điểm danh của buổi này trước khi xoá buổi học." });
    if (!store.deleteSchedule(schedule.id)) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    res.status(204).end();
  }));
  return router;
}
