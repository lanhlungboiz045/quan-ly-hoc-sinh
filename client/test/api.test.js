import assert from "node:assert/strict";
import { test } from "node:test";
import { listStudents, login } from "../src/api.js";

test("listStudents sends encoded query and returns JSON", async () => {
  const originalFetch = global.fetch;
  let requestedUrl;
  global.fetch = async (url) => {
    requestedUrl = url;
    return new Response(JSON.stringify([{ id: 1, full_name: "Nguyễn Minh An" }]), { status: 200 });
  };

  const students = await listStudents("Minh An");
  assert.equal(requestedUrl, "/api/students?q=Minh%20An");
  assert.equal(students[0].full_name, "Nguyễn Minh An");

  global.fetch = originalFetch;
});

test("listStudents exposes API errors", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({ error: "Lỗi máy chủ" }), { status: 500 });

  await assert.rejects(() => listStudents(), { message: "Lỗi máy chủ" });
  global.fetch = originalFetch;
});

test("authentication requests send same-origin cookies", async () => {
  const originalFetch = global.fetch;
  let requestOptions;
  global.fetch = async (_url, options) => {
    requestOptions = options;
    return new Response(JSON.stringify({ user: { id: 1 } }), { status: 200 });
  };
  await login({ username: "admin", password: "secret" });
  assert.equal(requestOptions.credentials, "same-origin");
  global.fetch = originalFetch;
});
