// Hàm thuần cho màn nhập điểm: tạo nháp, đọc ô điểm, kiểm tra và tạo dữ liệu gửi.
import { checkField, checkRecord, rules } from "../../../../shared/validation.js";
import { formatDay } from "../../lib/format.js";

const IDENTITY_FIELDS = ["title", "assessed_at", "max_score"];
const NOT_A_NUMBER = "Điểm phải là số, ví dụ 8 hoặc 8,5.";

// Bài kiểm tra được nhận biết bằng đúng ba trường này, giữ nguyên từng ký tự.
export const identityOf = ({ title, assessed_at, max_score }) => ({ title, assessed_at, max_score });
export const isSameAssessment = (a, b) => IDENTITY_FIELDS.every((field) => a[field] === b[field]);

export const scoreText = (value) => String(value).replace(".", ",");

export function parseScore(text) {
  const trimmed = text.trim();
  if (!trimmed) return { value: null };
  // "1.000" có thể là một nghìn viết kiểu Việt Nam: hỏi lại thay vì hiểu thành 1.
  if (/\.\d{3}$/.test(trimmed)) return { error: NOT_A_NUMBER };
  return /^-?\d+([.,]\d+)?$/.test(trimmed) ? { value: Number(trimmed.replace(",", ".")) } : { error: NOT_A_NUMBER };
}

export const canReceiveScore = (student) => student.enrollment_id !== null;

/**
 * Chữ phân biệt các em trùng tên trong lớp: { student_id: chữ }, chỉ có em bị trùng.
 * Dùng ngày sinh; thiếu ngày sinh thì dùng mã, trùng cả ngày sinh thì kèm thêm mã.
 */
export function sameNameDetails(students) {
  // Khoảng trắng thừa và cách mã hóa dấu khác nhau vẫn hiện ra giống hệt nhau.
  const nameOf = ({ full_name: name }) => name.normalize("NFC").trim().replace(/\s+/g, " ");
  const details = {};
  for (const student of students) {
    const { student_id: id, date_of_birth: birthday } = student;
    const others = students.filter((other) => other.student_id !== id && nameOf(other) === nameOf(student));
    if (!others.length) continue;
    const isUnique = birthday && others.every((other) => other.date_of_birth !== birthday);
    details[id] = [birthday && formatDay(birthday), !isUnique && `Mã ${id}`].filter(Boolean).join(", ");
  }
  return details;
}

function draftRow(student, cell, copy, detail) {
  return {
    key: `${student.student_id}:${cell?.grade_id ?? "new"}`,
    student_id: student.student_id,
    full_name: student.full_name,
    detail,
    has_left: !canReceiveScore(student),
    copy,
    grade_id: cell?.grade_id ?? null,
    score: cell ? scoreText(cell.score) : "",
    note: cell?.note ?? "",
    // Điểm và ghi chú đúng như máy chủ gửi, để máy chủ biết có ai sửa sau đó không.
    previous: cell && { score: cell.score, note: cell.note },
  };
}

// original: bài đang sửa, hoặc null khi thêm bài mới.
export function createDraft({ assessments, students }, original, today) {
  const columns = original
    ? assessments.flatMap((assessment, index) => (isSameAssessment(assessment, original) ? [{ index, copy: assessment.copy }] : []))
    : [];
  const details = sameNameDetails(students);
  return {
    title: original?.title ?? "",
    assessed_at: original?.assessed_at ?? today,
    max_score: scoreText(original?.max_score ?? 10),
    rows: students.flatMap((student) => {
      const detail = details[student.student_id];
      const graded = columns.filter(({ index }) => student.cells[index]);
      if (graded.length) return graded.map(({ index, copy }) => draftRow(student, student.cells[index], copy, detail));
      return canReceiveScore(student) ? [draftRow(student, null, 1, detail)] : [];
    }),
  };
}

function checkAssessment(draft, original) {
  // Ô điểm tối đa không bị sửa thì giữ đúng số cũ, dù số đó không hợp quy tắc hiện nay.
  const max = original && draft.max_score === scoreText(original.max_score) ? { value: original.max_score } : parseScore(draft.max_score);
  const data = { title: draft.title, assessed_at: draft.assessed_at, max_score: max.value };
  const { values, errors } = checkRecord("grades", data, {
    fields: IDENTITY_FIELDS,
    skip: (field) => original !== null && data[field] === original[field],
  });
  if (max.error) errors.max_score = "Điểm tối đa phải là số, ví dụ 10.";
  return { values, errors };
}

/**
 * Kiểm tra nháp. original là bài đang sửa hoặc null.
 * cells có cùng dạng với danh sách ô sai của máy chủ; payload là null khi còn chỗ sai.
 */
export function validateDraft(draft, original) {
  const { values: assessment, errors: fields } = checkAssessment(draft, original);
  const maxScore = assessment.max_score;
  const maxChanged = Boolean(original) && maxScore !== original.max_score;
  const isOverMax = (score) => maxScore !== undefined && score > maxScore;
  const cells = [];
  const entries = [];

  for (const row of draft.rows) {
    const { student_id, grade_id, previous } = row;
    const fail = (field, message) => cells.push({ student_id, grade_id, field, message });
    const overMax = () => fail("score", `Điểm vượt quá điểm tối đa ${maxScore.toLocaleString("vi-VN")}.`);
    // Chữ còn nguyên như lúc mở thì dùng đúng số đã tải.
    const parsed = previous && row.score === scoreText(previous.score) ? { value: previous.score } : parseScore(row.score);
    const noteChanged = row.note !== (previous?.note ?? "");
    const changed = Boolean(parsed.error) || parsed.value !== (previous?.score ?? null) || noteChanged;
    if (!changed) {
      // Hạ điểm tối đa thì mọi điểm đang có cũng phải vừa.
      if (maxChanged && isOverMax(parsed.value)) overMax();
      continue;
    }
    if (parsed.error) fail("score", parsed.error);
    else if (parsed.value === null) {
      if (noteChanged && row.note.trim()) fail("score", "Nhập điểm trước khi ghi chú.");
      else if (grade_id === null) continue;
    } else {
      const { error } = checkField(rules.grades.score, parsed.value);
      if (error) fail("score", error);
      else if (isOverMax(parsed.value)) overMax();
    }
    const { error: noteError } = checkField(rules.grades.note, row.note);
    if (noteError) fail("note", noteError);
    entries.push({ student_id, grade_id, score: parsed.value, note: row.note, ...(previous && { previous }) });
  }

  const valid = !Object.keys(fields).length && !cells.length;
  return { fields, cells, payload: valid ? { original, assessment, entries } : null };
}
