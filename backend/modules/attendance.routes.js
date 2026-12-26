import express from "express";
import { requireAdmin } from "../auth.js";
import { requireAssignedClass } from "../permissions.js";
import { badRequest, optionalIntId, requireIntId, validated, wrap } from "../http.js";

function attendancePayload(body) {
  const data = validated("attendance", body);
  return { scheduleId: data.schedule_id, enrollmentId: data.enrollment_id, status: data.status, note: data.note };
}

export function createAttendanceRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listAttendance({ scheduleId: optionalIntId(req.query.scheduleId, "Buổi học") }))));
  router.get("/session/:id", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Buổi học");
    const data = await store.attendanceRoster(id);
    if (!data) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!await requireAssignedClass(db, req, res, data.schedule.class_id)) return;
    res.json(data);
  }));
  router.put("/session/:id", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Buổi học");
    const data = await store.attendanceRoster(id);
    if (!data) return res.status(404).json({ error: "Không tìm thấy buổi học." });
    if (!await requireAssignedClass(db, req, res, data.schedule.class_id)) return;
    if (!Array.isArray(req.body?.records)) throw badRequest("Danh sách điểm danh không hợp lệ.");
    if (req.body.records.length > 500) throw badRequest("Một buổi học không thể có quá 500 học sinh.");
    const records = req.body.records.map((record) => attendancePayload({ ...record, schedule_id: id }));
    res.json({ records: await store.saveAttendanceSession(id, records) });
  }));
  router.delete("/session/:id", requireAdmin, wrap(async (req, res) => {
    await store.clearAttendance(requireIntId(req.params.id, "Buổi học"), req.query.count);
    res.status(204).end();
  }));
  router.post("/", requireAdmin, wrap(async (req, res) => res.status(201).json(await store.saveAttendance(attendancePayload(req.body)))));
  const setNotified = (userIdOf) => wrap(async (req, res) => {
    const row = await store.setAbsenceNotified(requireIntId(req.params.id, "Bản ghi chuyên cần"), userIdOf(req));
    if (!row) return res.status(404).json({ error: "Không tìm thấy chuyên cần." });
    res.json({ id: row.id, notified_at: row.notified_at });
  });
  router.post("/:id/notified", requireAdmin, setNotified((req) => req.user.id));
  router.delete("/:id/notified", requireAdmin, setNotified(() => null));
  router.patch("/:id", requireAdmin, wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Bản ghi chuyên cần");
    const row = await store.updateAttendance(id, attendancePayload(req.body));
    if (!row) return res.status(404).json({ error: "Không tìm thấy chuyên cần." });
    res.json(row);
  }));
  router.delete("/:id", requireAdmin, wrap(async (req, res) => await store.deleteAttendance(requireIntId(req.params.id, "Bản ghi chuyên cần")) ? res.status(204).end() : res.status(404).json({ error: "Không tìm thấy chuyên cần." })));
  return router;
}
