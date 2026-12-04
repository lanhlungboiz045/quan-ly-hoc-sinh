import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabase } from "../db.js";
import { hashPassword, verifyPassword, createSession, findSessionUser, destroySession } from "../auth.js";

test("hashes passwords and creates revocable opaque sessions", async () => {
  const first = await hashPassword("mật-khẩu-mạnh");
  const second = await hashPassword("mật-khẩu-mạnh");
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, "mật-khẩu-mạnh");
  assert.equal(await verifyPassword("mật-khẩu-mạnh", first), true);
  assert.equal(await verifyPassword("sai", first), false);

  const db = createDatabase(":memory:");
  const user = db.prepare("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES (?, ?, ?, ?, 'ADMIN')").run("admin", "Quản trị", first.hash, first.salt);
  const session = createSession(db, user.lastInsertRowid);
  assert.equal(typeof session.token, "string");
  assert.equal(db.prepare("SELECT token_hash FROM sessions").get().token_hash === session.token, false);
  assert.equal(findSessionUser(db, session.token).username, "admin");
  destroySession(db, session.token);
  assert.equal(findSessionUser(db, session.token), undefined);
  db.close();
});
