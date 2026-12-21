import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatabase, initializeDatabase } from "../db.js";
import { createTestDatabase } from "../pg-test-helper.js";

test("maps PostgreSQL sslmode=require to encrypted transport without certificate verification", async () => {
  const pool = createDatabase("postgresql://user:password@localhost:5432/database?sslmode=require");
  try {
    assert.match(pool.options.connectionString, /sslmode=no-verify/);
  } finally {
    await pool.end();
  }
});

test("rejects an invalid database URL without echoing its value", () => {
  const invalidValue = "private-database-password";
  assert.throws(
    () => createDatabase(invalidValue),
    (error) => error.message === "DATABASE_URL must be a valid PostgreSQL connection string."
      && !error.message.includes(invalidValue),
  );
});

test("initializes PostgreSQL schema idempotently and enforces foreign keys", async () => {
  const db = await createTestDatabase();
  try {
    await initializeDatabase(db);
    const tables = await db.query(`SELECT table_name FROM information_schema.tables
      WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`);
    const actual = tables.rows.map((row) => row.table_name);
    for (const table of ["schema_migrations", "users", "sessions", "students", "classes", "class_teachers", "enrollments", "schedules", "attendance_records", "grades", "payments"]) {
      assert.ok(actual.includes(table), `missing ${table}`);
    }

    const versions = await db.query("SELECT version FROM schema_migrations ORDER BY version");
    assert.deepEqual(versions.rows.map((row) => row.version), [1]);
    await assert.rejects(
      db.query("INSERT INTO sessions(user_id, token_hash, expires_at) VALUES (999, 'x', '2030-01-01T00:00:00.000Z')"),
      (error) => error.code === "23503",
    );
    await assert.rejects(
      db.query("INSERT INTO students(full_name, grade_level) VALUES ('Học sinh ngoài THCS', 5)"),
      (error) => error.code === "23514",
    );
  } finally {
    await db.close();
  }
});

test("database schema and case-insensitive indexes remain stable on reinitialization", async () => {
  const db = await createTestDatabase();
  try {
    await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('Teacher', 'Giáo viên', 'hash', 'salt', 'TEACHER')");
    await assert.rejects(
      db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('teacher', 'Giáo viên khác', 'hash', 'salt', 'TEACHER')"),
      (error) => error.code === "23505",
    );
    await initializeDatabase(db);
    const version = await db.query("SELECT COUNT(*) AS count FROM schema_migrations");
    assert.equal(version.rows[0].count, 1);
    const users = await db.query("SELECT COUNT(*) AS count FROM users");
    assert.equal(users.rows[0].count, 1);
  } finally {
    await db.close();
  }
});
