import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword, createSession, findSessionUser, destroySession } from "../auth.js";
import { createTestDatabase } from "../pg-test-helper.js";

test("hashes passwords and creates revocable opaque sessions", async () => {
  const first = await hashPassword("mật-khẩu-mạnh");
  const second = await hashPassword("mật-khẩu-mạnh");
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, "mật-khẩu-mạnh");
  assert.equal(await verifyPassword("mật-khẩu-mạnh", first), true);
  assert.equal(await verifyPassword("sai", first), false);

  const db = await createTestDatabase();
  try {
    const user = await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ($1, $2, $3, $4, 'ADMIN') RETURNING id", ["admin", "Quản trị", first.hash, first.salt]);
    const session = await createSession(db, user.rows[0].id);
    assert.equal(typeof session.token, "string");
    const stored = await db.query("SELECT token_hash FROM sessions");
    assert.notEqual(stored.rows[0].token_hash, session.token);
    assert.equal((await findSessionUser(db, session.token)).username, "admin");
    await destroySession(db, session.token);
    assert.equal(await findSessionUser(db, session.token), undefined);
  } finally {
    await db.close();
  }
});
