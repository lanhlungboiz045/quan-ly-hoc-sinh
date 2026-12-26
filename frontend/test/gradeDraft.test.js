import assert from "node:assert/strict";
import { test } from "node:test";
import { createDraft, parseScore, validateDraft } from "../src/features/classes/gradeDraft.js";

const today = "2026-12-26";
const quiz = { title: "Bài 1", assessed_at: "2026-12-05", max_score: 10 };
const cell = (id, score, note = "") => ({ grade_id: id, score, note });

// An đã có điểm, Bình chưa có, Chi đã nghỉ và có điểm, Dũng đã nghỉ và chưa có điểm.
const gradebook = (assessment = quiz, first = cell(11, 8.5, "Tốt")) => ({
  assessments: [{ ...assessment, copy: 1 }],
  students: [
    { student_id: 1, enrollment_id: 101, full_name: "Nguyễn An", left_on: null, cells: [first] },
    { student_id: 2, enrollment_id: 102, full_name: "Trần Bình", left_on: null, cells: [null] },
    { student_id: 3, enrollment_id: null, full_name: "Lê Chi", left_on: "2026-12-10", cells: [cell(13, 6)] },
    { student_id: 4, enrollment_id: null, full_name: "Võ Dũng", left_on: "2026-12-01", cells: [null] },
  ],
});
const openQuiz = (book = gradebook()) => {
  const assessment = book.assessments[0];
  const original = { title: assessment.title, assessed_at: assessment.assessed_at, max_score: assessment.max_score };
  return { draft: createDraft(book, original, today), original };
};
const edit = (draft, studentId, change) => ({
  ...draft,
  rows: draft.rows.map((row) => (row.student_id === studentId ? { ...row, ...change } : row)),
});

test("parseScore reads Vietnamese decimals and keeps blank apart from zero", () => {
  for (const [text, value] of [["8", 8], ["8,5", 8.5], ["8.5", 8.5], [" 8 ", 8], ["0", 0], ["", null], ["  ", null]]) {
    assert.deepEqual(parseScore(text), { value }, JSON.stringify(text));
  }
  for (const text of ["1.234,5", "8,", ",5", "abc", "8 5", "1e2"]) {
    assert.deepEqual(parseScore(text), { error: "Điểm phải là số, ví dụ 8 hoặc 8,5." }, text);
  }
});

test("a dot before exactly three digits is refused because it may be a thousands separator", () => {
  for (const text of ["1.000", "8.125", " 1.000 "]) {
    assert.deepEqual(parseScore(text), { error: "Điểm phải là số, ví dụ 8 hoặc 8,5." }, text);
  }
  assert.deepEqual([parseScore("8.5"), parseScore("8.50"), parseScore("1000")], [{ value: 8.5 }, { value: 8.5 }, { value: 1000 }]);
  const draft = { ...createDraft(gradebook(), null, today), title: "Bài 2", max_score: "1.000" };
  assert.deepEqual(validateDraft(draft, null).fields, { max_score: "Điểm tối đa phải là số, ví dụ 10." });
});

test("createDraft lists active students and only those who left with a score", () => {
  const { draft } = openQuiz();
  assert.deepEqual(draft.rows.map((row) => [row.student_id, row.grade_id, row.score, row.note]), [
    [1, 11, "8,5", "Tốt"],
    [2, null, "", ""],
    [3, 13, "6", ""],
  ]);
  const added = createDraft(gradebook(), null, today);
  assert.deepEqual([added.title, added.assessed_at, added.max_score], ["", today, "10"]);
  assert.deepEqual(added.rows.map((row) => row.student_id), [1, 2]);
});

test("createDraft gives a student with two scores for one assessment two rows", () => {
  const book = {
    assessments: [{ ...quiz, title: "Khác", copy: 1 }, { ...quiz, copy: 1 }, { ...quiz, copy: 2 }],
    students: [
      { student_id: 1, enrollment_id: 101, full_name: "Nguyễn An", left_on: null, cells: [null, cell(11, 8), cell(12, 9)] },
      { student_id: 2, enrollment_id: 102, full_name: "Trần Bình", left_on: null, cells: [cell(20, 5), null, null] },
    ],
  };
  const { rows } = createDraft(book, quiz, today);
  assert.deepEqual(rows.map((row) => [row.student_id, row.grade_id, row.copy]), [[1, 11, 1], [1, 12, 2], [2, null, 1]]);
});

test("validateDraft sends only changed cells and turns a cleared cell into a deletion", () => {
  const { draft, original } = openQuiz();
  assert.deepEqual(validateDraft(draft, original), { fields: {}, cells: [], payload: { original: quiz, assessment: quiz, entries: [] } });

  const changed = edit(edit(draft, 2, { score: "7" }), 3, { score: "" });
  assert.deepEqual(validateDraft(changed, original).payload.entries, [
    { student_id: 2, grade_id: null, score: 7, note: "" },
    { student_id: 3, grade_id: 13, score: null, note: "", previous: { score: 6, note: "" } },
  ]);
  // Chỉ sửa ghi chú vẫn phải gửi kèm điểm và giá trị đã tải.
  assert.deepEqual(validateDraft(edit(draft, 1, { note: "Khá" }), original).payload.entries, [
    { student_id: 1, grade_id: 11, score: 8.5, note: "Khá", previous: { score: 8.5, note: "Tốt" } },
  ]);
  // Viết lại cùng một điểm không phải là thay đổi.
  assert.deepEqual(validateDraft(edit(draft, 1, { score: "8.50" }), original).payload.entries, []);
});

test("validateDraft sends the loaded note back exactly, even when it is null", () => {
  const { draft, original } = openQuiz(gradebook(quiz, cell(11, 8, null)));
  assert.deepEqual(validateDraft(edit(draft, 1, { score: "9" }), original).payload.entries[0], {
    student_id: 1, grade_id: 11, score: 9, note: "", previous: { score: 8, note: null },
  });
});

test("validateDraft reports every wrong cell and scores above the maximum", () => {
  const { draft, original } = openQuiz();
  const wrong = edit(edit(edit(draft, 1, { score: "11" }), 2, { score: "abc" }), 3, { score: "7,123", note: "x".repeat(1001) });
  const { cells, payload } = validateDraft(wrong, original);
  assert.equal(payload, null);
  assert.deepEqual(cells, [
    { student_id: 1, grade_id: 11, field: "score", message: "Điểm vượt quá điểm tối đa 10." },
    { student_id: 2, grade_id: null, field: "score", message: "Điểm phải là số, ví dụ 8 hoặc 8,5." },
    { student_id: 3, grade_id: 13, field: "score", message: "Điểm chỉ nhận tối đa 2 chữ số thập phân." },
    { student_id: 3, grade_id: 13, field: "note", message: "Ghi chú không được dài quá 1000 ký tự." },
  ]);
});

test("validateDraft never drops a typed note that has no score", () => {
  const { draft, original } = openQuiz();
  const message = "Nhập điểm trước khi ghi chú.";
  assert.equal(validateDraft(edit(draft, 2, { note: "Vắng" }), original).cells[0].message, message);
  assert.equal(validateDraft(edit(draft, 1, { score: "", note: "Vắng" }), original).cells[0].message, message);
});

test("validateDraft reports untouched scores that no longer fit a lowered maximum", () => {
  const { draft, original } = openQuiz();
  const { cells } = validateDraft({ ...draft, max_score: "8" }, original);
  assert.deepEqual(cells, [{ student_id: 1, grade_id: 11, field: "score", message: "Điểm vượt quá điểm tối đa 8." }]);
});

test("validateDraft checks the title, the date and the maximum", () => {
  const draft = { ...createDraft(gradebook(), null, today), title: " ", assessed_at: "2999-01-01", max_score: "mười" };
  const { fields, payload } = validateDraft(draft, null);
  assert.deepEqual(Object.keys(fields), ["title", "assessed_at", "max_score"]);
  assert.equal(fields.max_score, "Điểm tối đa phải là số, ví dụ 10.");
  assert.equal(payload, null);
});

test("validateDraft ignores an untouched title that today's rules would refuse", () => {
  const old = { title: "  Bài   cũ ", assessed_at: "2999-01-01", max_score: 10.125 };
  const { draft, original } = openQuiz(gradebook(old, cell(11, 8.123, "")));
  const { fields, cells, payload } = validateDraft(edit(draft, 2, { score: "8,5" }), original);
  assert.deepEqual([fields, cells], [{}, []]);
  assert.deepEqual(payload, {
    original: old,
    assessment: old,
    entries: [{ student_id: 2, grade_id: null, score: 8.5, note: "" }],
  });
});
