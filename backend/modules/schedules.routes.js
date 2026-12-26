import express from "express";
import { toWallClock } from "../dates.js";
import { requireAssignedClass } from "../permissions.js";
import { MAX_BULK_SESSIONS } from "../../shared/weeklySessions.js";
import { badRequest, optionalIntId, requireIntId, validated, wrap } from "../http.js";

function schedulePayload(body) {
  return validated("schedules", {
    ...body,
    starts_at: toWallClock(body.starts_at) ?? body.starts_at,
    ends_at: toWallClock(body.ends_at) ?? body.ends_at,
  });
}

export function createSchedulesRouter(db, store) {
  const router = express.Router();
  router.get("/", wrap(async (req, res) => {
    const classId = optionalIntId(req.query.classId, "Lớp học");
    if (classId && !await requireAssignedClass(db, req, res, classId)) return;
    res.json(await store.listSchedules({ classId, teacherId: req.user.role === "TEACHER" ? req.user.id : undefined }));
  }));
  router.post("/", wrap(async (req, res) => {
    const classId = requireIntId(req.body?.class_id, "Lớp học");
    if (!await requireAssignedClass(db, req, res, classId)) return;
    res.status(201).json(await store.createSchedule(schedulePayload(req.body), req.user.id));
  }));
  // Tạo cả loạt buổi học của một lớp; sai một buổi thì không tạo buổi nào.
  router.post("/bulk", wrap(async (req, res) => {
    const classId = requireIntId(req.body?.class_id, "Lớp học");
    if (!await requireAssignedClass(db, req, res, classId)) return;
    const { sessions, location, notes } = req.body;
    if (!Array.isArray(sessions) || !sessions.length || sessions.length > MAX_BULK_SESSIONS) {
      throw badRequest(`Mỗi lần tạo từ 1 đến ${MAX_BULK_SESSIONS} buổi học.`);
    }
    const rows = sessions.map((session) => schedulePayload({
      class_id: classId, location, notes, starts_at: session?.starts_at, ends_at: session?.ends_at,
    }));
    res.status(201).json(await store.createSchedules(classId, rows, req.user.id));
  }));
  router.patch("/:id", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Buổi học");
    const old = await store.getSchedule(id);
    if (!old) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    const classId = requireIntId(req.body?.class_id, "Lớp học");
    if (!await requireAssignedClass(db, req, res, old.class_id) || !await requireAssignedClass(db, req, res, classId)) return;
    const data = schedulePayload(req.body);
    if (classId !== old.class_id && await store.scheduleHasAttendance(old.id)) {
      return res.status(409).json({ error: "Buổi học đã có điểm danh. Hãy xoá điểm danh của buổi này trước khi chuyển sang lớp khác." });
    }
    res.json(await store.updateSchedule(old.id, data));
  }));
  router.delete("/:id", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Buổi học");
    const schedule = await store.getSchedule(id);
    if (!schedule) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!await requireAssignedClass(db, req, res, schedule.class_id)) return;
    if (await store.scheduleHasAttendance(schedule.id)) return res.status(409).json({ error: "Buổi học đã có điểm danh. Hãy xoá điểm danh của buổi này trước khi xoá buổi học." });
    if (!await store.deleteSchedule(schedule.id)) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    res.status(204).end();
  }));
  return router;
}
