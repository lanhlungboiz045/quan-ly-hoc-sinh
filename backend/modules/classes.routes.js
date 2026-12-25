import express from "express";
import { requireAdmin } from "../auth.js";
import { badRequest, gradeLevel, requireIntId, validated, wrap } from "../http.js";
import { highlightValue, studentPayload } from "../studentPayload.js";

const MAX_CLASS_IMPORT_STUDENTS = 200;

function classPayload(body) {
  return validated("classes", { ...body, monthly_fee_vnd: body?.monthly_fee_vnd ?? 0 });
}

export function createClassesRouter(db, store) {
  const router = express.Router();
  router.get("/", requireAdmin, wrap(async (req, res) => res.json(await store.listClasses({ includeInactive: true }))));
  router.post("/", requireAdmin, wrap(async (req, res) => {
    const data = classPayload(req.body);
    res.status(201).json(await store.createClass({ name: data.name, description: data.description, monthlyFeeVnd: data.monthly_fee_vnd, gradeLevel: data.grade_level }));
  }));
  router.post("/import", requireAdmin, wrap(async (req, res) => {
    const { name } = validated("classes", req.body, { fields: ["name"] });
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
      const data = studentPayload(row, { prefix: `Dòng ${index + 1}: ` });
      return { ...data, grade_level: grade, highlight: highlightValue(row.highlight) };
    });
    res.status(201).json(await store.importClass({ name, gradeLevel: grade, students }));
  }));
  router.get("/:id/roster", requireAdmin, wrap(async (req, res) => {
    res.json(await store.listRoster(requireIntId(req.params.id, "Lớp học")));
  }));
  router.post("/:id/roster", requireAdmin, wrap(async (req, res) => {
    const classId = requireIntId(req.params.id, "Lớp học");
    const data = studentPayload(req.body);
    const result = await store.addRosterStudent({ classId, data, allowDuplicate: req.body?.allow_duplicate === true });
    if (result.duplicate) return res.status(409).json({ error: `Đã có hồ sơ học sinh tên “${data.full_name}”.` });
    res.status(201).json(result.student);
  }));
  router.patch("/:id", requireAdmin, wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Lớp học");
    const data = classPayload(req.body);
    if (![undefined, true, false].includes(req.body.is_active)) throw badRequest("Tình trạng lớp không hợp lệ.");
    const row = await store.updateClass(id, {
      name: data.name,
      description: data.description,
      monthlyFeeVnd: data.monthly_fee_vnd,
      gradeLevel: req.body.grade_level === undefined ? undefined : data.grade_level,
      isActive: req.body.is_active !== false,
    });
    if (!row) return res.status(404).json({ error: "Không tìm thấy lớp học." });
    res.json(row);
  }));
  router.put("/:id/teachers", requireAdmin, wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Lớp học");
    if (!Array.isArray(req.body?.teacher_ids)) throw badRequest("Danh sách giáo viên không hợp lệ.");
    const teacherIds = req.body.teacher_ids.map((teacherId) => requireIntId(teacherId, "Giáo viên"));
    res.json({ teacher_ids: await store.assignTeachers(id, teacherIds) });
  }));
  return router;
}
