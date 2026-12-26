import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

let db;
let server;
let baseUrl;
let store;
let teacher;
let adminCookie;
let teacherCookie;
let otherTeacherCookie;

before(async () => {
  db = await createTestDatabase();
  store = createStore(db);
  await createAccount("admin", "password-test-admin-1", "ADMIN");
  teacher = await createAccount("teacher", "password-test-teacher-1", "TEACHER");
  await createAccount("teacher2", "password-test-teacher-2", "TEACHER");

  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  adminCookie = await signIn("admin", "password-test-admin-1");
  teacherCookie = await signIn("teacher", "password-test-teacher-1");
  otherTeacherCookie = await signIn("teacher2", "password-test-teacher-2");
});

beforeEach(async () => {
  await db.query("TRUNCATE students, classes, class_teachers, enrollments, grades RESTART IDENTITY CASCADE");
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function createAccount(username, password, role) {
  const credentials = await hashPassword(password);
  return store.createUser({ username, displayName: username, passwordHash: credentials.hash, passwordSalt: credentials.salt, role });
}

async function signIn(username, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
  assert.equal(response.status, 200);
  return response.headers.get("set-cookie").split(";")[0];
}

const call = (classRow, { cookie = teacherCookie, method = "GET", body, query = "" } = {}) => fetch(`${baseUrl}/api/classes/${classRow.id}/grades${query}`, {
  method, headers: { ...(cookie && { cookie }), ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body),
});

async function reply(response, status = 200) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}

const read = async (classRow) => reply(await call(classRow));
const save = async (classRow, body, status) => reply(await call(classRow, { method: "PUT", body }), status);
// count: số điểm người dùng đã thấy khi được hỏi.
const remove = async (classRow, identity, count, status) => reply(await call(classRow, { method: "DELETE", query: `?${new URLSearchParams({ ...identity, count })}` }), status);

async function addClass(name) {
  const classRow = await store.createClass({ name, gradeLevel: 9 });
  await store.assignTeachers(classRow.id, [teacher.id]);
  return classRow;
}

async function addStudent(classRow, name, dateOfBirth) {
  const student = await store.createStudent({ full_name: name, date_of_birth: dateOfBirth });
  return store.createEnrollment({ classId: classRow.id, studentId: student.id, joinedOn: "2026-09-01" });
}

const rejoin = (classRow, enrollment) => store.createEnrollment({ classId: classRow.id, studentId: enrollment.student_id, joinedOn: "2026-11-01" });
const leave = (enrollment) => store.leaveEnrollment(enrollment.id, "2026-10-01");

const identity = (title = "15 phút", assessedAt = "2026-10-05", maxScore = 10) => ({ title, assessed_at: assessedAt, max_score: maxScore });

// Chèn thẳng vào database như dữ liệu cũ, không qua quy tắc hiện nay.
async function addGrade(enrollment, assessment, score, note = "") {
  const result = await db.query("INSERT INTO grades(enrollment_id, title, assessed_at, max_score, score, note) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
    [enrollment.id, assessment.title, assessment.assessed_at, assessment.max_score, score, note]);
  return result.rows[0].id;
}

const entry = (enrollment, score, gradeId = null, note = "") => ({ student_id: enrollment.student_id, grade_id: gradeId, score, note });
// Sửa hoặc xóa một điểm: previous là điểm và ghi chú người dùng đã thấy.
const edit = (enrollment, gradeId, seen, score, note = "", seenNote = "") => ({ ...entry(enrollment, score, gradeId, note), previous: { score: seen, note: seenNote } });
const table = async () => (await db.query("SELECT id, enrollment_id, title, assessed_at, max_score, score, note FROM grades ORDER BY id")).rows;
const scores = async () => (await table()).map((row) => row.score);

const CONFLICT = "Có người vừa sửa điểm bài này. Tải lại trang rồi nhập lại các ô còn thiếu.";
const GONE = "Bài kiểm tra này đã bị sửa hoặc xóa. Tải lại trang để xem bản mới.";
const DUPLICATE = "Lớp đã có bài kiểm tra cùng tên, ngày và điểm tối đa.";
const EMPTY = "Nhập điểm cho ít nhất một em. Muốn bỏ cả bài, dùng “Xóa bài”.";

test("groups old grades into assessments and shows a duplicate score in a second column", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An", "2012-10-05");
  const binh = await addStudent(math, "Bình");
  const first = await addGrade(an, identity(), 7, "cũ");
  const second = await addGrade(an, identity(), 8);
  const midterm = await addGrade(binh, identity("Giữa kỳ", "2026-11-01"), 9);

  const body = await read(math);
  assert.deepEqual(body.assessments.map((a) => [a.title, a.copy]), [["Giữa kỳ", 1], ["15 phút", 1], ["15 phút", 2]]);
  assert.deepEqual(body.assessments[1], { ...identity(), copy: 1 });
  assert.deepEqual(body.students, [
    { student_id: an.student_id, enrollment_id: an.id, full_name: "An", date_of_birth: "2012-10-05", left_on: null, cells: [null, { grade_id: first, score: 7, note: "cũ" }, { grade_id: second, score: 8, note: "" }] },
    { student_id: binh.student_id, enrollment_id: binh.id, full_name: "Bình", date_of_birth: "", left_on: null, cells: [{ grade_id: midterm, score: 9, note: "" }, null, null] },
  ]);
});

test("keeps a withdrawn student only when they have a grade, without an enrollment to add to", async () => {
  const math = await addClass("Toán 9A");
  const graded = await addStudent(math, "An");
  await addGrade(graded, identity(), 7);
  await leave(graded);
  await leave(await addStudent(math, "Bình"));

  const { students } = await read(math);
  assert.deepEqual(students.map((s) => [s.full_name, s.enrollment_id, s.left_on]), [["An", null, "2026-10-01"]]);
});

test("merges the grades of a student who left and joined again", async () => {
  const math = await addClass("Toán 9A");
  const first = await addStudent(math, "An");
  await addGrade(first, identity(), 7);
  await leave(first);
  const second = await rejoin(math, first);
  await addGrade(second, identity("Giữa kỳ", "2026-11-05"), 8);

  const { students } = await read(math);
  assert.equal(students.length, 1);
  assert.deepEqual([students[0].enrollment_id, students[0].left_on, students[0].cells.map((c) => c.score)], [second.id, null, [8, 7]]);
});

test("a teacher saves a whole assessment at once and blank cells stay without a grade", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  await addStudent(math, "Chi");

  const body = await save(math, { original: null, assessment: identity("  Bài   1 "), entries: [entry(an, 0), entry(binh, 8.5, null, " tốt ")] });
  assert.deepEqual(body, { saved: 2, deleted: 0 });
  const book = await read(math);
  assert.deepEqual(book.assessments, [{ ...identity("Bài 1"), copy: 1 }]);
  assert.deepEqual(book.students.map((s) => s.cells[0] && [s.cells[0].score, s.cells[0].note]), [[0, ""], [8.5, "tốt"], null]);
});

test("a new grade goes on the active enrollment and an edited one keeps its enrollment", async () => {
  const math = await addClass("Toán 9A");
  const old = await addStudent(math, "An");
  const gradeId = await addGrade(old, identity(), 5);
  await leave(old);
  const current = await rejoin(math, old);

  await save(math, { original: identity(), assessment: identity(), entries: [edit(old, gradeId, 5, 6)] });
  await save(math, { original: null, assessment: identity("Giữa kỳ"), entries: [entry(old, 9)] });
  assert.deepEqual((await table()).map((row) => [row.enrollment_id, row.score]), [[old.id, 6], [current.id, 9]]);
});

test("one wrong cell saves nothing and names every wrong cell", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  const chi = await addStudent(math, "Chi");

  const body = await save(math, { original: null, assessment: identity(), entries: [entry(an, 9), entry(binh, 11), entry(chi, -1)] }, 400);
  assert.equal(body.error, "Có 2 ô chưa đúng. Chưa lưu ô nào.");
  assert.deepEqual(body.cells.map((c) => [c.student_id, c.grade_id, c.field]).sort(), [[binh.student_id, null, "score"], [chi.student_id, null, "score"]]);
  assert.equal(body.cells.find((c) => c.student_id === binh.student_id).message, "Điểm vượt quá điểm tối đa 10.");
  assert.deepEqual(await table(), []);

  const bad = await save(math, { original: null, assessment: identity(), entries: [entry(an, "9", null, "x".repeat(1001))] }, 400);
  assert.deepEqual(bad.cells.map((c) => c.field), ["score", "note"]);
  assert.deepEqual(await table(), []);
});

test("renaming applies to the whole class only and to every duplicate column", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const other = await addStudent(await addClass("Văn 9A"), "Bình");
  await addGrade(an, identity(), 7);
  await addGrade(an, identity(), 8);
  await addGrade(other, identity(), 9);

  assert.deepEqual(await save(math, { original: identity(), assessment: identity(" Miệng ", "2026-10-06", 20), entries: [] }), { saved: 0, deleted: 0 });
  assert.deepEqual((await table()).map((r) => [r.title, r.assessed_at, r.max_score]),
    [["Miệng", "2026-10-06", 20], ["Miệng", "2026-10-06", 20], ["15 phút", "2026-10-05", 10]]);
});

test("the maximum and a score can change in the same save, in either direction", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const gradeId = await addGrade(an, identity(), 9);

  await save(math, { original: identity(), assessment: identity("15 phút", "2026-10-05", 5), entries: [edit(an, gradeId, 9, 4)] });
  await save(math, { original: identity("15 phút", "2026-10-05", 5), assessment: identity("15 phút", "2026-10-05", 100), entries: [edit(an, gradeId, 4, 90)] });
  assert.deepEqual((await table()).map((r) => [r.score, r.max_score]), [[90, 100]]);
});

test("lowering the maximum below an existing score is refused with the student", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  await addGrade(an, identity(), 4);
  const high = await addGrade(binh, identity(), 9);

  const body = await save(math, { original: identity(), assessment: identity("15 phút", "2026-10-05", 7.5), entries: [] }, 400);
  assert.deepEqual(body.cells, [{ student_id: binh.student_id, grade_id: high, field: "score", message: "Điểm vượt quá điểm tối đa 7,5." }]);
  assert.deepEqual((await table()).map((r) => r.max_score), [10, 10]);
});

test("refuses an assessment equal to another one in the class", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  await addGrade(an, identity(), 7);
  await addGrade(an, identity("Giữa kỳ"), 8);

  const created = await save(math, { original: null, assessment: identity(), entries: [entry(binh, 5)] }, 409);
  assert.equal(created.error, DUPLICATE);
  const renamed = await save(math, { original: identity("Giữa kỳ"), assessment: identity(), entries: [] }, 409);
  assert.equal(renamed.error, DUPLICATE);
  assert.deepEqual((await table()).map((r) => r.title), ["15 phút", "Giữa kỳ"]);
});

test("edits scores of an old assessment whose title has extra spaces", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  // Ngày ở tương lai cũng là dữ liệu quy tắc hiện nay không nhận.
  const old = identity("Bài  1 ", "2099-01-01");
  const gradeId = await addGrade(an, old, 5);

  assert.deepEqual(await save(math, { original: old, assessment: old, entries: [edit(an, gradeId, 5, 6)] }), { saved: 1, deleted: 0 });
  assert.deepEqual((await table()).map((r) => [r.title, r.assessed_at, r.score]), [["Bài  1 ", "2099-01-01", 6]]);
  const changed = await save(math, { original: old, assessment: { ...old, assessed_at: "2099-01-02" }, entries: [] }, 400);
  assert.equal(changed.error, "Ngày đánh giá không được ở tương lai.");
});

test("a second teacher adding the same student's score gets 409 and no second grade", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  await addGrade(binh, identity(), 7);
  const request = { original: identity(), assessment: identity(), entries: [entry(an, 8)] };

  await save(math, request);
  assert.equal((await save(math, request, 409)).error, CONFLICT);
  assert.deepEqual(await scores(), [7, 8]);
});

test("a second teacher editing or clearing a grade someone changed gets 409 and nothing is saved", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  const first = await addGrade(an, identity(), 7);
  const second = await addGrade(binh, identity(), 6, "cũ");
  const change = (...entries) => ({ original: identity(), assessment: identity(), entries });

  await save(math, change(edit(an, first, 7, 8), edit(binh, second, 6, 6, "mới", "cũ")));
  const stored = await table();
  for (const request of [
    change(edit(an, first, 7, 9)),
    change(edit(binh, second, 6, 5, "cũ", "cũ")),
    change(edit(an, first, 7, null)),
    // Một ô cũ làm cả lần lưu bị từ chối.
    change(edit(an, first, 8, 10), edit(binh, second, 6, 5, "cũ", "cũ")),
    { original: identity(), assessment: identity("Miệng"), entries: [edit(an, first, 7, 9)] },
  ]) {
    assert.equal((await save(math, request, 409)).error, CONFLICT);
  }
  assert.deepEqual(await table(), stored);
});

test("refuses a grade id belonging to another class", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  await addGrade(an, identity(), 7);
  const other = await addClass("Văn 9A");
  const foreign = await addGrade(await rejoin(other, an), identity(), 9);
  const stored = await table();

  for (const score of [1, null]) {
    const body = await save(math, { original: identity(), assessment: identity(), entries: [edit(an, foreign, 9, score)] }, 409);
    assert.equal(body.error, CONFLICT);
  }
  assert.deepEqual(await table(), stored);
});

test("refuses grade ids that no longer match the assessment or the student", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  const gradeId = await addGrade(an, identity(), 7);
  const elsewhere = await addGrade(an, identity("Giữa kỳ"), 8);

  for (const request of [
    { original: identity(), assessment: identity(), entries: [edit(an, elsewhere, 8, 1)] },
    { original: identity(), assessment: identity(), entries: [edit(binh, gradeId, 7, 1)] },
    { original: identity(), assessment: identity(), entries: [edit(an, 999999, 7, 1)] },
    { original: null, assessment: identity("Miệng"), entries: [edit(an, gradeId, 7, 1)] },
  ]) {
    assert.equal((await save(math, request, 409)).error, CONFLICT);
  }
  assert.equal((await save(math, { original: identity("Đã xóa"), assessment: identity("Đã xóa"), entries: [] }, 409)).error, GONE);
  assert.deepEqual(await scores(), [7, 8]);
});

test("clearing a cell deletes its grade, clearing the last one is refused", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  const first = await addGrade(an, identity(), 7);
  const last = await addGrade(binh, identity(), 8);
  const change = (entries) => ({ original: identity(), assessment: identity(), entries });

  assert.deepEqual(await save(math, change([edit(an, first, 7, null)])), { saved: 0, deleted: 1 });
  assert.equal((await save(math, change([edit(binh, last, 8, null)]), 400)).error, EMPTY);
  assert.equal((await save(math, { original: null, assessment: identity("Miệng"), entries: [] }, 400)).error, EMPTY);
  assert.deepEqual(await scores(), [8]);
});

test("a note without a score is refused, a note with a score is kept", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");

  const body = await save(math, { original: null, assessment: identity(), entries: [entry(an, null, null, "vắng")] }, 400);
  assert.deepEqual(body.cells, [{ student_id: an.student_id, grade_id: null, field: "score", message: "Nhập điểm trước khi ghi chú." }]);
  await save(math, { original: null, assessment: identity(), entries: [{ ...entry(an, 6, null, "làm lại"), previous: "bỏ qua" }] });
  assert.deepEqual((await table()).map((r) => [r.score, r.note]), [[6, "làm lại"]]);
});

test("a withdrawn student's grade can be corrected but not added", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  const gradeId = await addGrade(an, identity(), 7);
  await addGrade(binh, identity("Giữa kỳ"), 5);
  await leave(an);
  await leave(binh);

  const added = await save(math, { original: identity(), assessment: identity(), entries: [entry(binh, 6)] }, 400);
  assert.deepEqual(added.cells, [{ student_id: binh.student_id, grade_id: null, field: "score", message: "Học sinh không còn học lớp này nên không nhập thêm được." }]);
  await save(math, { original: identity(), assessment: identity(), entries: [edit(an, gradeId, 7, 8)] });
  assert.deepEqual(await scores(), [8, 5]);
  await addGrade(an, identity(), 9);
  await save(math, { original: identity(), assessment: identity(), entries: [edit(an, gradeId, 8, null)] });
  assert.deepEqual(await scores(), [5, 9]);
});

test("deleting an assessment removes it from this class only", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const other = await addClass("Văn 9A");
  const title = identity("Bài  1 & 2 ");
  await addGrade(an, title, 7);
  await addGrade(an, title, 8);
  await addGrade(an, identity("Giữa kỳ"), 9);
  await addGrade(await addStudent(other, "Bình"), title, 6);

  assert.deepEqual(await remove(math, title, 2), { deleted: 2 });
  assert.deepEqual(await scores(), [9, 6]);
  assert.equal((await remove(math, title, 2, 409)).error, GONE);
  for (const query of [{ title: "x" }, { title: "x", assessed_at: "2026-10-05", max_score: "" }, { title: "x", assessed_at: "2026-10-05", max_score: "a" }]) {
    await remove(math, query, 1, 400);
  }
});

test("deleting is refused when the number of scores is not the one the user saw", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const binh = await addStudent(math, "Bình");
  await addGrade(an, identity(), 7);
  await addGrade(binh, identity(), 8);
  await addGrade(binh, identity("Giữa kỳ"), 9);
  const stored = await table();

  for (const count of [1, 3, 0]) assert.equal((await remove(math, identity(), count, 409)).error, CONFLICT, String(count));
  for (const query of ["", "&count=", "&count=a", "&count=-2", "&count=2.0", "&count=2&count=2"]) {
    const response = await call(math, { method: "DELETE", query: `?${new URLSearchParams(identity())}${query}` });
    assert.ok((await reply(response, 400)).error, query);
  }
  assert.deepEqual(await table(), stored);
  assert.deepEqual(await remove(math, identity(), 2), { deleted: 2 });
});

test("teachers of other classes get 403 on every grade endpoint, anonymous users 401", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  await addGrade(an, identity(), 7);
  const requests = [
    {},
    { method: "PUT", body: { original: null, assessment: identity("Miệng"), entries: [entry(an, 5)] } },
    { method: "DELETE", query: `?${new URLSearchParams({ ...identity(), count: 1 })}` },
  ];
  for (const request of requests) {
    assert.equal((await call(math, { ...request, cookie: otherTeacherCookie })).status, 403, request.method);
    assert.equal((await call(math, { ...request, cookie: null })).status, 401, request.method);
    assert.equal((await call({ id: 999999 }, request)).status, 404, request.method);
  }
  assert.deepEqual(await scores(), [7]);
  assert.equal((await call(math, { cookie: adminCookie })).status, 200);
});

test("rejects a malformed body", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const gradeId = await addGrade(an, identity(), 7);
  const base = { original: identity(), assessment: identity(), entries: [] };
  const fresh = { ...base, original: null, assessment: identity("Miệng") };

  for (const body of [
    { ...base, entries: {} },
    { ...base, entries: Array.from({ length: 501 }, (_, index) => ({ student_id: index + 1, grade_id: null, score: 1, note: "" })) },
    { ...fresh, entries: [entry(an, 1), entry(an, 2)] },
    { ...base, entries: [edit(an, gradeId, 7, 1), edit(an, gradeId, 7, 2)] },
    { ...base, entries: [null] },
    { ...base, entries: [{ grade_id: null, score: 1 }] },
    { ...base, entries: [{ student_id: an.student_id, score: 1 }] },
    { ...base, original: "15 phút" },
    { ...base, original: { ...identity(), max_score: "10" } },
    { original: null, entries: [] },
    { ...base, assessment: null },
    { assessment: identity(), entries: [] },
    { ...base, entries: [entry(an, 1, gradeId)] },
    { ...base, entries: [entry(an, null, gradeId)] },
    ...[null, 7, {}, { score: 7 }, { note: "" }, { score: "7", note: "" }, { score: 7, note: 1 }]
      .map((previous) => ({ ...base, entries: [{ ...entry(an, 1, gradeId), previous }] })),
  ]) {
    assert.ok((await save(math, body, 400)).error);
  }
  assert.deepEqual(await scores(), [7]);
});

test("refuses an edit without a note so the stored note is not erased", async () => {
  const math = await addClass("Toán 9A");
  const an = await addStudent(math, "An");
  const gradeId = await addGrade(an, identity(), 7, "cũ");
  const withoutNote = edit(an, gradeId, 7, 8, "", "cũ");
  delete withoutNote.note;

  await save(math, { original: identity(), assessment: identity(), entries: [withoutNote] }, 400);
  assert.deepEqual((await table()).map((r) => [r.score, r.note]), [[7, "cũ"]]);
});
