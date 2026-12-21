import express from "express";
import { requireAdmin } from "../auth.js";
import { requireAssignedClass } from "../permissions.js";
import { badRequest, intId, wrap } from "../http.js";

function attendancePayload(body = {}) {
  const scheduleId = intId(body.schedule_id);
  const enrollmentId = intId(body.enrollment_id);
  if (!Number.isInteger(scheduleId) || !Number.isInteger(enrollmentId) || !["PRESENT", "ABSENT", "LATE", "EXCUSED"].includes(body.status)) throw badRequest("Thông tin chuyên cần không hợp lệ.");
  return { scheduleId, enrollmentId, status: body.status, note: body.note };
}

export function createAttendanceRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listAttendance({ scheduleId: req.query.scheduleId ? intId(req.query.scheduleId) : undefined }))));
  router.get("/session/:id", wrap(async (req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Buổi học không hợp lệ." });
    const data = await store.attendanceRoster(id);
    if (!data) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!await requireAssignedClass(db, req, res, data.schedule.class_id)) return;
    res.json(data);
  }));
  router.put("/session/:id", wrap(async (req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Buổi học không hợp lệ." });
    const data = await store.attendanceRoster(id);
    if (!data) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!await requireAssignedClass(db, req, res, data.schedule.class_id)) return;
    if (!Array.isArray(req.body?.records)) throw badRequest("Danh sách điểm danh không hợp lệ.");
    if (req.body.records.length > 500) throw badRequest("Một buổi học không thể có quá 500 học sinh.");
    const records = req.body.records.map((record) => {
      const enrollmentId = intId(record?.enrollment_id);
      if (!Number.isInteger(enrollmentId) || !["PRESENT", "ABSENT", "LATE", "EXCUSED"].includes(record?.status)) throw badRequest("Thông tin chuyên cần không hợp lệ.");
      return { enrollmentId, status: record.status, note: record.note };
    });
    const rows = await store.saveAttendanceSession(id, records);
    if (!rows) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    res.json({ records: rows });
  }));
  router.post("/", requireAdmin, wrap(async (req, res) => res.status(201).json(await store.saveAttendance(attendancePayload(req.body)))));
  router.patch("/:id", requireAdmin, wrap(async (req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Bản ghi chuyên cần không hợp lệ." });
    const row = await store.updateAttendance(id, attendancePayload(req.body));
    if (!row) return res.status(404).json({ error: "Không tìm thấy chuyên cần." });
    res.json(row);
  }));
  router.delete("/:id", requireAdmin, wrap(async (req, res) => await store.deleteAttendance(intId(req.params.id)) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy chuyên cần." })));
  return router;
}
