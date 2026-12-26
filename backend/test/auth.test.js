import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword, createSession, requireUser } from "../auth.js";
import { createTestDatabase } from "../pg-test-helper.js";

async function signedInUser(db, token, now) {
  const req = { headers: { cookie: `sid=${token}` } };
  const res = { status(code) { this.code = code; return this; }, json() {} };
  await requireUser(db, { now })(req, res, () => {});
  return req.user ?? res.code;
}

test("hashes passwords and creates opaque sessions that expire", async () => {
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
    assert.equal((await signedInUser(db, session.token)).username, "admin");
    assert.equal(await signedInUser(db, session.token, () => Date.parse(session.expiresAt)), 401);
    assert.equal((await db.query("SELECT 1 FROM sessions")).rows.length, 0);
  } finally {
    await db.close();
  }
});
