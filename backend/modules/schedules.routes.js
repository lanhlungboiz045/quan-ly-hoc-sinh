import express from "express";
import { requireAdmin } from "../auth.js";
import { isValidDate, toWallClock } from "../dates.js";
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

function requireBoolean(value, label) {
  if (typeof value !== "boolean") throw badRequest(`${label} không hợp lệ.`);
  return value;
}

export function createSchedulesRouter(db, store) {
  const router = express.Router();
  // Trả buổi học trên đường dẫn, hoặc undefined sau khi đã gửi 404 hay 403.
  async function requestedSchedule(req, res) {
    const schedule = await store.getSchedule(requireIntId(req.params.id, "Buổi học"));
    if (!schedule) {
      res.status(404).json({ error: "Không tìm thấy buổi học." });
      return undefined;
    }
    return await requireAssignedClass(db, req, res, schedule.class_id) ? schedule : undefined;
  }
  // Làm một việc với buổi học rồi trả Session đã cập nhật.
  const sessionAction = (action) => wrap(async (req, res) => {
    const schedule = await requestedSchedule(req, res);
    if (!schedule) return;
    await action(schedule.id, req);
    // Buổi học có thể vừa bị người khác xóa.
    const session = await store.getSession(schedule.id);
    if (!session) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    res.json(session);
  });
  router.get("/", wrap(async (req, res) => {
    const classId = optionalIntId(req.query.classId, "Lớp học");
    if (classId && !await requireAssignedClass(db, req, res, classId)) return;
    res.json(await store.listSchedules({ classId, teacherId: req.user.role === "TEACHER" ? req.user.id : undefined }));
  }));
  router.get("/week", wrap(async (req, res) => {
    const { from } = req.query;
    if (!isValidDate(from)) throw badRequest("Ngày đầu tuần phải theo định dạng YYYY-MM-DD.");
    const classId = optionalIntId(req.query.classId, "Lớp học");
    if (classId && !await requireAssignedClass(db, req, res, classId)) return;
    const teacherId = req.user.role === "TEACHER" ? req.user.id : optionalIntId(req.query.teacherId, "Giáo viên");
    res.json(await store.weekSessions({ from, classId, teacherId }));
  }));
  router.post("/", wrap(async (req, res) => {
    const classId = requireIntId(req.body?.class_id, "Lớp học");
    if (!await requireAssignedClass(db, req, res, classId)) return;
    const makeupFor = optionalIntId(req.body.makeup_for, "Buổi nghỉ cần bù");
    const data = schedulePayload(req.body);
    res.status(201).json(makeupFor
      ? await store.createMakeup(makeupFor, data, req.user.id)
      : await store.createSchedule(data, req.user.id));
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
    const old = await requestedSchedule(req, res);
    if (!old) return;
    const classId = requireIntId(req.body?.class_id, "Lớp học");
    if (!await requireAssignedClass(db, req, res, classId)) return;
    res.json(await store.updateSchedule(old.id, schedulePayload(req.body)));
  }));
  router.delete("/:id", wrap(async (req, res) => {
    const schedule = await requestedSchedule(req, res);
    if (!schedule) return;
    await store.deleteSchedule(schedule.id);
    res.status(204).end();
  }));
  router.post("/:id/cancel", sessionAction((id, req) => store.cancel(id, req.user.id, {
    makeupSkipped: requireBoolean(req.body?.makeup_skipped ?? false, "Lựa chọn không cần bù"),
  })));
  router.delete("/:id/cancel", sessionAction((id) => store.restore(id)));
  router.put("/:id/makeup-skipped", sessionAction((id, req) => store.setMakeupSkipped(id, requireBoolean(req.body?.skipped, "Lựa chọn không cần bù"))));
  router.post("/:id/cancel-notified", requireAdmin, sessionAction((id, req) => store.setCancelNotified(id, req.user.id)));
  router.delete("/:id/cancel-notified", requireAdmin, sessionAction((id) => store.setCancelNotified(id, null)));
  return router;
}
