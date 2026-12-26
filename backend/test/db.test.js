import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { types } from "pg";
import { createDatabase, initializeDatabase, withTransaction } from "../db.js";
import { createTestDatabase } from "../pg-test-helper.js";

test("keeps PostgreSQL DATE values as YYYY-MM-DD strings", () => {
  assert.equal(types.getTypeParser(1082)("2026-12-05"), "2026-12-05");
});

test("maps PostgreSQL sslmode=require to encrypted transport without certificate verification", async () => {
  const pool = createDatabase("postgresql://user:password@localhost:5432/database?sslmode=require");
  try {
    assert.match(pool.options.connectionString, /sslmode=no-verify/);
  } finally {
    await pool.end();
  }
});

test("survives idle connection errors and bounds the wait for a connection", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const pool = createDatabase("postgresql://user:password@localhost:5432/database?sslmode=disable");
  try {
    assert.doesNotThrow(() => pool.emit("error", new Error("Connection terminated unexpectedly"), {}));
    assert.equal(log.mock.callCount(), 1);
    assert.ok(pool.options.connectionTimeoutMillis > 0);
  } finally {
    await pool.end();
  }
});

test("a connection lost during a transaction rejects instead of crashing", async (t) => {
  t.mock.method(console, "error", () => {});
  const client = new EventEmitter();
  let released = 0;
  client.query = async () => ({ rows: [], rowCount: 0 });
  client.release = () => { released++; };
  const lost = new Error("Connection terminated unexpectedly");
  await assert.rejects(withTransaction({ connect: async () => client }, async () => {
    assert.equal(client.listenerCount("error"), 1);
    client.emit("error", lost);
    throw lost;
  }), lost);
  assert.equal(released, 1);
  assert.equal(client.listenerCount("error"), 0);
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
    assert.deepEqual(versions.rows.map((row) => row.version), [1, 2, 3, 4, 5, 6]);
    const studentColumns = await db.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'students'`);
    const columnNames = studentColumns.rows.map((row) => row.column_name);
    for (const name of ["call_name", "gender", "school_class", "school_name", "parent_name", "registered_subjects"]) {
      assert.ok(columnNames.includes(name), `missing students.${name}`);
    }
    const indexes = await db.query("SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()");
    const indexNames = indexes.rows.map((row) => row.indexname);
    for (const name of [
      "idx_sessions_user_id",
      "idx_sessions_expires_at",
      "idx_enrollments_student_id",
      "idx_enrollments_class_status",
      "idx_schedules_class_starts_at",
      "idx_grades_enrollment_id",
      "idx_payments_billing_month",
      "idx_attendance_pending_absence",
      "schedules_makeup_for_unique",
    ]) {
      assert.ok(indexNames.includes(name), `missing index ${name}`);
    }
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
    assert.equal(version.rows[0].count, 6);
    const users = await db.query("SELECT COUNT(*) AS count FROM users");
    assert.equal(users.rows[0].count, 1);
  } finally {
    await db.close();
  }
});

test("reinitializing a current database keeps a pending absence pending", async () => {
  const db = await createTestDatabase();
  try {
    await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('admin', 'Quản lý', 'hash', 'salt', 'ADMIN')");
    await db.query("INSERT INTO classes(name) VALUES ('Toán 7')");
    await db.query("INSERT INTO students(full_name) VALUES ('Nguyễn An')");
    await db.query("INSERT INTO enrollments(class_id, student_id, joined_on) VALUES (1, 1, '2026-01-01')");
    await db.query("INSERT INTO schedules(class_id, starts_at, ends_at, created_by) VALUES (1, '2026-01-02T09:00:00', '2026-01-02T10:00:00', 1)");
    await db.query("INSERT INTO attendance_records(schedule_id, enrollment_id, status) VALUES (1, 1, 'ABSENT')");

    await initializeDatabase(db);

    const { rows } = await db.query("SELECT status, notified_at FROM attendance_records");
    assert.deepEqual(rows, [{ status: "ABSENT", notified_at: null }]);
  } finally {
    await db.close();
  }
});

test("upgrading to version 5 treats existing absences as already handled", async () => {
  const db = await createTestDatabase();
  try {
    await db.query("ALTER TABLE attendance_records DROP COLUMN notified_at, DROP COLUMN notified_by");
    await db.query("DELETE FROM schema_migrations WHERE version = 5");
    await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('admin', 'Quản lý', 'hash', 'salt', 'ADMIN')");
    await db.query("INSERT INTO classes(name) VALUES ('Toán 7')");
    await db.query("INSERT INTO students(full_name) VALUES ('Nguyễn An'), ('Trần Bình')");
    await db.query("INSERT INTO enrollments(class_id, student_id, joined_on) VALUES (1, 1, '2026-01-01'), (1, 2, '2026-01-01')");
    await db.query("INSERT INTO schedules(class_id, starts_at, ends_at, created_by) VALUES (1, '2026-01-02T09:00:00', '2026-01-02T10:00:00', 1)");
    await db.query("INSERT INTO attendance_records(schedule_id, enrollment_id, status) VALUES (1, 1, 'ABSENT'), (1, 2, 'PRESENT')");

    await initializeDatabase(db);

    const { rows } = await db.query("SELECT status, notified_at, notified_by FROM attendance_records");
    assert.equal(rows.length, 2);
    const absent = rows.find((row) => row.status === "ABSENT");
    const present = rows.find((row) => row.status === "PRESENT");
    assert.ok(absent.notified_at);
    assert.equal(absent.notified_by, null);
    assert.equal(present.notified_at, null);
  } finally {
    await db.close();
  }
});

test("upgrading to version 6 keeps sessions and marks none as cancelled", async () => {
  const db = await createTestDatabase();
  try {
    await db.query(`ALTER TABLE schedules DROP COLUMN IF EXISTS cancelled_at, DROP COLUMN IF EXISTS cancelled_by,
      DROP COLUMN IF EXISTS cancel_notified_at, DROP COLUMN IF EXISTS cancel_notified_by,
      DROP COLUMN IF EXISTS makeup_skipped, DROP COLUMN IF EXISTS makeup_for`);
    await db.query("DELETE FROM schema_migrations WHERE version = 6");
    await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('admin', 'Quản lý', 'hash', 'salt', 'ADMIN')");
    await db.query("INSERT INTO classes(name) VALUES ('Toán 7')");
    await db.query("INSERT INTO students(full_name) VALUES ('Nguyễn An')");
    await db.query("INSERT INTO enrollments(class_id, student_id, joined_on) VALUES (1, 1, '2026-01-01')");
    await db.query("INSERT INTO schedules(class_id, starts_at, ends_at, created_by) VALUES (1, '2026-01-02T09:00:00', '2026-01-02T10:00:00', 1)");
    await db.query("INSERT INTO attendance_records(schedule_id, enrollment_id, status) VALUES (1, 1, 'PRESENT')");

    await initializeDatabase(db);

    const { rows } = await db.query("SELECT * FROM schedules");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].starts_at, "2026-01-02T09:00:00");
    assert.equal(rows[0].cancelled_at, null);
    assert.equal(rows[0].makeup_skipped, false);
    assert.equal(rows[0].makeup_for, null);
    const records = await db.query("SELECT schedule_id, status FROM attendance_records");
    assert.deepEqual(records.rows, [{ schedule_id: 1, status: "PRESENT" }]);

    const addMakeup = () => db.query(`INSERT INTO schedules(class_id, starts_at, ends_at, created_by, makeup_for)
      VALUES (1, '2026-01-03T09:00:00', '2026-01-03T10:00:00', 1, 1)`);
    await addMakeup();
    await assert.rejects(addMakeup(), (error) => error.code === "23505");
  } finally {
    await db.close();
  }
});
