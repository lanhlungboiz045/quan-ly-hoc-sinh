// Sổ điểm của lớp. Một "bài kiểm tra" là bộ (tên, ngày, điểm tối đa) trong lớp.
import { checkField, rules } from "../shared/validation.js";
import { withTransaction } from "./db.js";
import { badRequest, HttpError, requireIntId, validated } from "./http.js";
import { many, one } from "./query.js";

const MAX_ENTRIES = 500;
const CHANGED = "Bài kiểm tra này đã bị sửa hoặc xóa. Tải lại trang để xem bản mới.";
const CONFLICT = "Có người vừa sửa điểm bài này. Tải lại trang rồi nhập lại các ô còn thiếu.";
const IDENTITY_FIELDS = ["title", "assessed_at", "max_score"];

const keyOf = (row) => JSON.stringify(IDENTITY_FIELDS.map((field) => row[field]));

const classGrades = (executor, classId) => many(executor, `SELECT g.id, g.enrollment_id, e.student_id,
    g.title, g.assessed_at, g.max_score, g.score, g.note
  FROM grades g JOIN enrollments e ON e.id = g.enrollment_id WHERE e.class_id = $1 ORDER BY g.id`, [classId]);

// rows: điểm của lớp theo id tăng dần; students: danh sách đã sắp theo tên.
function groupGrades(rows, students) {
  const columns = new Map();
  const cells = new Map();
  const counts = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    const owner = `${row.student_id}:${key}`;
    const copy = (counts.get(owner) ?? 0) + 1;
    counts.set(owner, copy);
    const column = `${copy}:${key}`;
    columns.set(column, { title: row.title, assessed_at: row.assessed_at, max_score: row.max_score, copy });
    cells.set(`${row.student_id}:${column}`, { grade_id: row.id, score: row.score, note: row.note });
  }
  const ordered = [...columns].sort(([, a], [, b]) => b.assessed_at.localeCompare(a.assessed_at)
    || a.title.localeCompare(b.title, "vi") || a.max_score - b.max_score || a.copy - b.copy);
  const graded = new Set(rows.map((row) => row.student_id));
  return {
    assessments: ordered.map(([, assessment]) => assessment),
    students: students
      .filter((student) => student.enrollment_id !== null || graded.has(student.student_id))
      .map((student) => ({ ...student, cells: ordered.map(([column]) => cells.get(`${student.student_id}:${column}`) ?? null) })),
  };
}

export async function classGradebook(db, classId) {
  // Một dòng cho mỗi học sinh, dù em đã học lớp này nhiều đợt.
  const students = await many(db, `SELECT e.student_id,
      MAX(e.id) FILTER (WHERE e.status = 'ACTIVE') AS enrollment_id, s.full_name, s.date_of_birth,
      CASE WHEN bool_or(e.status = 'ACTIVE') THEN NULL ELSE MAX(e.left_on) END AS left_on
    FROM enrollments e JOIN students s ON s.id = e.student_id
    WHERE e.class_id = $1 GROUP BY e.student_id, s.full_name, s.date_of_birth ORDER BY s.full_name, e.student_id`, [classId]);
  return groupGrades(await classGrades(db, classId), students);
}

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

// Bài đang có chỉ kiểm tra kiểu dữ liệu: dữ liệu cũ có thể không đúng quy tắc hiện nay.
function parseIdentity(value) {
  if (!isObject(value) || typeof value.title !== "string" || typeof value.assessed_at !== "string" || !Number.isFinite(value.max_score)) {
    throw badRequest("Bài kiểm tra không hợp lệ.");
  }
  return { title: value.title, assessed_at: value.assessed_at, max_score: value.max_score };
}

// Điểm và ghi chú người dùng đã thấy trước khi sửa.
function parsePrevious(previous) {
  if (!isObject(previous) || !Number.isFinite(previous.score) || (previous.note !== null && typeof previous.note !== "string")) {
    throw badRequest("Danh sách điểm không hợp lệ.");
  }
  return { score: previous.score, note: previous.note ?? "" };
}

function parseEntries(entries) {
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) throw badRequest("Danh sách điểm không hợp lệ.");
  const gradeIds = new Set();
  const newStudents = new Set();
  return entries.map((entry) => {
    if (!isObject(entry)) throw badRequest("Danh sách điểm không hợp lệ.");
    const studentId = requireIntId(entry.student_id, "Học sinh");
    const gradeId = entry.grade_id === null ? null : requireIntId(entry.grade_id, "Điểm đánh giá");
    const [seen, key] = gradeId === null ? [newStudents, studentId] : [gradeIds, gradeId];
    if (seen.has(key)) throw badRequest("Danh sách điểm có ô bị lặp.");
    seen.add(key);
    // Sửa mà thiếu ghi chú sẽ xóa mất ghi chú đang lưu.
    if (gradeId !== null && entry.score !== null && entry.note === undefined) throw badRequest("Danh sách điểm không hợp lệ.");
    const previous = gradeId === null ? null : parsePrevious(entry.previous);
    return { student_id: studentId, grade_id: gradeId, score: entry.score, note: entry.note, previous };
  });
}

// Trường không đổi so với bài đang có được giữ nguyên từng ký tự.
function parseAssessment(assessment, original) {
  if (!isObject(assessment)) throw badRequest("Bài kiểm tra không hợp lệ.");
  return validated("grades", assessment, {
    fields: IDENTITY_FIELDS,
    skip: (field) => original !== null && assessment[field] === original[field],
  });
}

async function lockClass(client, classId) {
  // Bảng grades không có ràng buộc duy nhất; khóa dòng lớp để hai lần lưu không tạo trùng.
  await one(client, "SELECT id FROM classes WHERE id = $1 FOR UPDATE", [classId]);
}

// Kiểm tra từng ô; trả về các điểm cần thêm, sửa, xóa hoặc đúng một danh sách ô sai.
function planChanges({ entries, current, activeEnrollments, maxScore }) {
  const errors = [];
  const fail = (cell, field, message) => errors.push({ student_id: cell.student_id, grade_id: cell.grade_id, field, message });
  const overMax = `Điểm vượt quá điểm tối đa ${maxScore.toLocaleString("vi-VN")}.`;
  const kept = new Map(current.map((grade) => [grade.id, grade]));
  const added = [];
  const edited = new Map();
  const deleted = [];

  for (const entry of entries) {
    if (entry.score === null) {
      if (entry.grade_id === null) fail(entry, "score", "Nhập điểm trước khi ghi chú.");
      else {
        deleted.push(entry.grade_id);
        kept.delete(entry.grade_id);
      }
      continue;
    }
    const enrollmentId = entry.grade_id === null ? activeEnrollments.get(entry.student_id) : kept.get(entry.grade_id).enrollment_id;
    const score = checkField(rules.grades.score, entry.score);
    const note = checkField(rules.grades.note, entry.note);
    if (enrollmentId === undefined) fail(entry, "score", "Học sinh không còn học lớp này nên không nhập thêm được.");
    else if (score.error) fail(entry, "score", score.error);
    else if (score.value > maxScore) fail(entry, "score", overMax);
    if (note.error) fail(entry, "note", note.error);
    const values = { enrollment_id: enrollmentId, score: score.value, note: note.value };
    if (entry.grade_id === null) added.push(values);
    else edited.set(entry.grade_id, values);
  }
  // Điểm không nằm trong lần sửa này cũng phải vừa với điểm tối đa mới.
  const touched = new Set(entries.map((entry) => entry.grade_id));
  for (const grade of kept.values()) {
    if (!touched.has(grade.id) && grade.score > maxScore) fail({ student_id: grade.student_id, grade_id: grade.id }, "score", overMax);
  }

  if (errors.length) throw new HttpError(`Có ${errors.length} ô chưa đúng. Chưa lưu ô nào.`, 400, { cells: errors });
  if (!kept.size && !added.length) throw badRequest("Nhập điểm cho ít nhất một em. Muốn bỏ cả bài, dùng “Xóa bài”.");
  return { added, edited, deleted, kept };
}

export async function saveAssessment(db, classId, body) {
  if (!isObject(body)) throw badRequest("Dữ liệu gửi lên không hợp lệ.");
  const original = body.original === null ? null : parseIdentity(body.original);
  const entries = parseEntries(body.entries);
  const assessment = parseAssessment(body.assessment, original);
  const renamed = original !== null && keyOf(assessment) !== keyOf(original);

  return withTransaction(db, async (client) => {
    await lockClass(client, classId);
    const grades = await classGrades(client, classId);
    const current = original ? grades.filter((grade) => keyOf(grade) === keyOf(original)) : [];
    if (original && !current.length) throw new HttpError(CHANGED, 409);
    if ((!original || renamed) && grades.some((grade) => keyOf(grade) === keyOf(assessment))) {
      throw new HttpError("Lớp đã có bài kiểm tra cùng tên, ngày và điểm tối đa.", 409);
    }

    const byId = new Map(current.map((grade) => [grade.id, grade]));
    const graded = new Set(current.map((grade) => grade.student_id));
    const stale = entries.some((entry) => {
      if (entry.grade_id === null) return entry.score !== null && graded.has(entry.student_id);
      const grade = byId.get(entry.grade_id);
      // Người khác đã sửa ô này sau khi người dùng mở bảng điểm.
      return grade?.student_id !== entry.student_id
        || grade.score !== entry.previous.score || (grade.note ?? "") !== entry.previous.note;
    });
    if (stale) throw new HttpError(CONFLICT, 409);

    const active = await many(client, "SELECT id, student_id FROM enrollments WHERE class_id = $1 AND status = 'ACTIVE'", [classId]);
    const { added, edited, deleted, kept } = planChanges({
      entries, current, maxScore: assessment.max_score,
      activeEnrollments: new Map(active.map((row) => [row.student_id, row.id])),
    });
    const { title, assessed_at: assessedAt, max_score: maxScore } = assessment;

    for (const id of deleted) await client.query("DELETE FROM grades WHERE id = $1", [id]);
    // Mỗi dòng cập nhật một lần, để điểm và điểm tối đa đổi cùng lúc.
    for (const grade of kept.values()) {
      const values = edited.get(grade.id);
      if (!values && !renamed) continue;
      const { score, note } = values ?? grade;
      await client.query(`UPDATE grades SET title = $1, assessed_at = $2, max_score = $3, score = $4, note = $5,
        updated_at = CURRENT_TIMESTAMP WHERE id = $6`, [title, assessedAt, maxScore, score, note, grade.id]);
    }
    for (const { enrollment_id: enrollmentId, score, note } of added) {
      await client.query("INSERT INTO grades(enrollment_id, title, assessed_at, max_score, score, note) VALUES ($1, $2, $3, $4, $5, $6)",
        [enrollmentId, title, assessedAt, maxScore, score, note]);
    }
    return { saved: added.length + edited.size, deleted: deleted.length };
  });
}

// count: số điểm người dùng đã thấy khi đồng ý xóa cả bài.
export async function deleteAssessment(db, classId, { title, assessed_at: assessedAt, max_score: maxScore, count }) {
  // Tham số trên đường dẫn là chuỗi.
  const identity = parseIdentity({
    title, assessed_at: assessedAt, max_score: typeof maxScore === "string" && maxScore.trim() ? Number(maxScore) : NaN,
  });
  if (typeof count !== "string" || !/^\d+$/.test(count)) throw badRequest("Số điểm cần xóa không hợp lệ.");
  return withTransaction(db, async (client) => {
    await lockClass(client, classId);
    const found = (await classGrades(client, classId)).filter((grade) => keyOf(grade) === keyOf(identity));
    if (!found.length) throw new HttpError(CHANGED, 409);
    if (found.length !== Number(count)) throw new HttpError(CONFLICT, 409);
    for (const { id } of found) await client.query("DELETE FROM grades WHERE id = $1", [id]);
    return { deleted: found.length };
  });
}
