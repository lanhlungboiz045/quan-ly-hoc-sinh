import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createTestDatabase } from "../pg-test-helper.js";
import { createStore } from "../store.js";

let db;
let server;
let baseUrl;

before(async () => {
  db = await createTestDatabase();
  const { hash, salt } = await hashPassword("password-test-admin-1");
  await createStore(db).createUser({ username: "admin", displayName: "Admin", passwordHash: hash, passwordSalt: salt, role: "ADMIN" });
});

beforeEach(async () => {
  // Mỗi test dùng một app mới để bộ đếm bắt đầu từ 0.
  if (server) await new Promise((resolve) => server.close(resolve));
  server = await new Promise((resolve) => {
    const listener = createApp(db).listen(0, "127.0.0.1", () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.close();
});

async function login(password, options = {}) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password }),
    ...options,
  });
  await response.arrayBuffer();
  return response;
}

test("parallel failed logins cannot exceed the limit", async () => {
  const statuses = (await Promise.all(Array.from({ length: 40 }, () => login("wrong")))).map((response) => response.status);
  assert.equal(statuses.filter((status) => status === 401).length, 10);
  assert.equal(statuses.filter((status) => status === 429).length, 30);
  assert.equal((await login("password-test-admin-1")).status, 429);
});

test("a successful login clears earlier failures", async () => {
  for (let index = 0; index < 9; index++) assert.equal((await login("wrong")).status, 401);
  assert.equal((await login("password-test-admin-1")).status, 200);
  for (let index = 0; index < 10; index++) assert.equal((await login("wrong")).status, 401);
  assert.equal((await login("wrong")).status, 429);
});

test("parallel successful logins release their slots", async () => {
  for (let round = 0; round < 2; round++) {
    const responses = await Promise.all(Array.from({ length: 10 }, () => login("password-test-admin-1")));
    assert.ok(responses.every((response) => response.status === 200));
  }
});
