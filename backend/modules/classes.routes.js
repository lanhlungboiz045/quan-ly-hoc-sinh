import express from "express";
import { requireAdmin } from "../auth.js";
import { badRequest, gradeLevel, requireIntId, requiredString, validateMoney, wrap } from "../http.js";
import { studentPayload, validateOptionalDate } from "../studentPayload.js";

const MAX_CLASS_IMPORT_STUDENTS = 200;

export function createClassesRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listClasses({ includeInactive: true }))));
  router.post("/", requireAdmin, wrap(async (req, res) => {
    const name = requiredString(req.body?.name, "Tên lớp");
    const monthlyFeeVnd = req.body?.monthly_fee_vnd ?? 0;
    validateMoney(monthlyFeeVnd);
    res.status(201).json(await store.createClass({ name, description: req.body.description, monthlyFeeVnd, gradeLevel: gradeLevel(req.body?.grade_level) }));
  }));
  router.post("/import", requireAdmin, wrap(async (req, res) => {
    const name = requiredString(req.body?.name, "Tên lớp");
    const grade = gradeLevel(req.body?.grade_level);
    if (grade === null) throw badRequest("Khối là bắt buộc.");
    if (!Array.isArray(req.body?.students) || !req.body.students.length) {
      throw badRequest("Danh sách học sinh nhập lớp không hợp lệ.");
    }
    if (req.body.students.length > MAX_CLASS_IMPORT_STUDENTS) {
      throw badRequest(`Mỗi lần chỉ nhập tối đa ${MAX_CLASS_IMPORT_STUDENTS} học sinh.`);
    }
    const students = req.body.students.map((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw badRequest(`Dòng học sinh thứ ${index + 1} không hợp lệ.`);
      }
      const data = studentPayload(row);
      if (!data.full_name) throw badRequest(`Dòng ${index + 1}: Họ tên là bắt buộc.`);
      validateOptionalDate(data.date_of_birth, `Ngày sinh dòng ${index + 1}`);
      return { ...data, grade_level: grade };
    });
    res.status(201).json(await store.importClass({ name, gradeLevel: grade, students }));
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
