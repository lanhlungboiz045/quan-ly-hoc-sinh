import express from "express";
import { isValidDate } from "../dates.js";
import { requireAdmin } from "../auth.js";
import { requireAssignedClass, teacherCanAccessStudent } from "../permissions.js";
import { gradeLevel, intId, requiredString, wrap } from "../http.js";

const textFields = ["full_name", "date_of_birth", "contact_phone", "address", "notes"];

function studentPayload(body = {}) {
  return {
    ...Object.fromEntries(textFields.map((key) => [
      key,
      typeof body[key] === "string" ? body[key].trim() : "",
    ])),
    grade_level: gradeLevel(body.grade_level),
  };
}

function validateOptionalDate(value, label) {
  if (value === undefined || value === null || value === "") return;
  if (!isValidDate(value)) throw new Error(`${label} phải theo định dạng YYYY-MM-DD.`);
}

export function createStudentsRouter(db, store) {
  const router = express.Router();

  router.get("/", wrap((req, res) => {
    const classId = req.query.classId ? intId(req.query.classId) : undefined;
    if (classId && !Number.isInteger(classId)) return res.status(400).json({ error: "Lớp học không hợp lệ." });
    if (classId && !requireAssignedClass(db, req, res, classId)) return;
    res.json(store.listStudents({
      query: String(req.query.q || "").trim(),
      classId,
      teacherId: req.user.role === "TEACHER" ? req.user.id : undefined,
      includeInactive: req.user.role === "ADMIN",
    }));
  }));
  router.post("/", requireAdmin, wrap((req, res) => {
    const data = studentPayload(req.body);
    requiredString(data.full_name, "Họ tên");
    validateOptionalDate(data.date_of_birth, "Ngày sinh");
    res.status(201).json(store.createStudent(data));
  }));

  const patchStudent = wrap((req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Học sinh không hợp lệ." });
    if (req.user.role === "TEACHER" && !teacherCanAccessStudent(db, req.user.id, id)) return res.status(403).json({ error: "Bạn không được phân công học sinh này." });
    const existing = store.getStudent(id);
    if (!existing) return res.status(404).json({ error: "Không tìm thấy học sinh." });
    const data = { ...existing, ...studentPayload({ ...existing, ...req.body }) };
    requiredString(data.full_name, "Họ tên");
    if (req.body?.date_of_birth !== undefined) validateOptionalDate(req.body.date_of_birth, "Ngày sinh");
    if (req.user.role === "ADMIN" && req.body?.status !== undefined) {
      if (!["ACTIVE", "INACTIVE"].includes(req.body.status)) throw new Error("Tình trạng học sinh không hợp lệ.");
      data.status = req.body.status;
    }
    res.json(store.updateStudent(id, data));
  });

  router.patch("/:id", patchStudent);
  router.put("/:id", patchStudent);
  router.delete("/:id", requireAdmin, wrap((req, res) => {
    const id = intId(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Học sinh không hợp lệ." });
    if (!store.deleteStudent(id)) return res.status(404).json({ error: "Không tìm thấy học sinh." });
    res.status(204).end();
  }));

  return router;
}
