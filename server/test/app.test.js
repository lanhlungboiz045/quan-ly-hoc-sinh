import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { createDatabase } from "../db.js";

let db;
let server;
let baseUrl;

before(async () => {
  db = createDatabase(":memory:");
  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  db.close();
});

async function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...options.headers },
  });
}

test("creates, finds, updates, and deletes a student", async () => {
  const created = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Nguyễn Minh An", parent_phone: "0901234567" }),
  });
  assert.equal(created.status, 201);
  const student = await created.json();
  assert.equal(student.full_name, "Nguyễn Minh An");
  assert.equal(student.parent_phone, "0901234567");
  assert.ok(student.id);

  const found = await request("/api/students?q=Minh");
  assert.equal(found.status, 200);
  assert.equal((await found.json()).length, 1);

  const updated = await request(`/api/students/${student.id}`, {
    method: "PUT",
    body: JSON.stringify({ full_name: "Nguyễn Minh Anh" }),
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).full_name, "Nguyễn Minh Anh");

  const deleted = await request(`/api/students/${student.id}`, { method: "DELETE" });
  assert.equal(deleted.status, 204);
  assert.deepEqual(await (await request("/api/students")).json(), []);
});

test("rejects blank name and missing students", async () => {
  const invalid = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "   " }),
  });
  assert.equal(invalid.status, 400);

  const missingUpdate = await request("/api/students/999", {
    method: "PUT",
    body: JSON.stringify({ full_name: "Không có" }),
  });
  assert.equal(missingUpdate.status, 404);

  const missingDelete = await request("/api/students/999", { method: "DELETE" });
  assert.equal(missingDelete.status, 404);
});

test("finds Vietnamese names without changing records", async () => {
  const created = await request("/api/students", {
    method: "POST",
    body: JSON.stringify({ full_name: "Trần Ánh Dương", parent_phone: "0987654321" }),
  });
  const student = await created.json();

  const found = await request("/api/students?q=%C3%A1nh");
  assert.equal((await found.json())[0].id, student.id);

  const all = await (await request("/api/students")).json();
  assert.equal(all.find((row) => row.id === student.id).full_name, "Trần Ánh Dương");
});
