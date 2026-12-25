import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

async function setup(t) {
  const db = await createTestDatabase();
  const store = createStore(db, { today: () => "2026-10-26" });
  t.after(() => db.close());
  return { db, store };
}

test("roster keeps withdrawn students, marks them yellow and lists each student once", async (t) => {
  const { store } = await setup(t);
  const classRow = await store.createClass({ name: "Văn 9", gradeLevel: 9 });
  const { student: an } = await store.addRosterStudent({ classId: classRow.id, data: { full_name: "Lê Thị An" } });
  const { student: chinh } = await store.addRosterStudent({ classId: classRow.id, data: { full_name: "Vũ Chinh" } });
  const { student: bao } = await store.addRosterStudent({ classId: classRow.id, data: { full_name: "Trần Bảo" } });
  assert.equal(an.grade_level, 9);

  const before = await store.listRoster(classRow.id);
  const enrollmentOf = (student) => before.find((row) => row.id === student.id).enrollment_id;
  await store.setEnrollmentHighlight(enrollmentOf(chinh), "GREEN");
  await store.leaveEnrollment(enrollmentOf(an), "2026-10-27");
  await store.leaveEnrollment(enrollmentOf(chinh), "2026-10-27");
  await store.leaveEnrollment(enrollmentOf(bao), "2026-10-27");
  await store.createEnrollment({ classId: classRow.id, studentId: bao.id, joinedOn: "2026-11-01" });

  const roster = Object.fromEntries((await store.listRoster(classRow.id)).map((row) => [row.full_name, row]));
  assert.equal(Object.keys(roster).length, 3);
  assert.equal(roster["Lê Thị An"].highlight, "YELLOW");
  assert.equal(roster["Lê Thị An"].enrollment_status, "INACTIVE");
  assert.equal(roster["Lê Thị An"].left_on, "2026-10-27");
  assert.equal(roster["Vũ Chinh"].highlight, "GREEN");
  assert.equal(roster["Trần Bảo"].enrollment_status, "ACTIVE");
  assert.equal(roster["Trần Bảo"].highlight, "");
});

test("class import stores and refreshes row colours", async (t) => {
  const { store } = await setup(t);
  const students = [{ full_name: "Lê Thị An", highlight: "YELLOW" }, { full_name: "Trần Bảo", highlight: "" }];
  const { class: classRow } = await store.importClass({ name: "Văn 9", gradeLevel: 9, students });
  const colours = async () => (await store.listRoster(classRow.id)).map((row) => row.highlight);
  assert.deepEqual(await colours(), ["YELLOW", ""]);
  await store.importClass({ name: "Văn 9", gradeLevel: 9, students: [{ full_name: "Trần Bảo", highlight: "GREEN" }, { full_name: "Lê Thị An", highlight: "" }] });
  assert.deepEqual(await colours(), ["YELLOW", "GREEN"]);
});

test("roster endpoints add students, guard duplicate names and validate colours", async (t) => {
  const { db, store } = await setup(t);
  for (const [username, role] of [["admin", "ADMIN"], ["teacher", "TEACHER"]]) {
    const { hash, salt } = await hashPassword("password-test-1");
    await store.createUser({ username, displayName: username, passwordHash: hash, passwordSalt: salt, role });
  }
  const server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (cookie) => (path, method = "GET", body) =>
    fetch(`${base}${path}`, { method, headers: { "content-type": "application/json", cookie }, body: body && JSON.stringify(body) });
  const signIn = async (username) => {
    const response = await call("")("/auth/login", "POST", { username, password: "password-test-1" });
    return call(response.headers.get("set-cookie").split(";")[0]);
  };
  const admin = await signIn("admin");
  const teacher = await signIn("teacher");
  const classRow = await store.createClass({ name: "Văn 9", gradeLevel: 9 });
  const path = `/classes/${classRow.id}/roster`;

  assert.equal((await admin(path, "POST", { full_name: " " })).status, 400);
  assert.equal((await admin(path, "POST", { full_name: "Lê Thị An" })).status, 201);
  assert.equal((await admin(path, "POST", { full_name: "lê thị an" })).status, 409);
  assert.equal((await admin(path, "POST", { full_name: "Lê Thị An", allow_duplicate: true })).status, 201);

  const roster = await (await admin(path)).json();
  assert.equal(roster.length, 2);
  const enrollment = `/enrollments/${roster[0].enrollment_id}`;
  assert.equal((await admin(enrollment, "PATCH", { highlight: "RED" })).status, 400);
  assert.equal((await admin(enrollment, "PATCH", { highlight: "GREEN" })).status, 200);
  assert.equal((await (await admin(path)).json())[0].highlight, "GREEN");

  assert.equal((await teacher(path)).status, 403);
  assert.equal((await teacher(enrollment, "PATCH", { highlight: "" })).status, 403);
});
