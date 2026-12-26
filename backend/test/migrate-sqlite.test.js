import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { migrateSqliteToPostgres } from "../migrate-sqlite.js";
import { createTestDatabase } from "../pg-test-helper.js";

function createLegacyDatabase(filename) {
  const sqlite = new Database(filename);
  sqlite.exec(`
    CREATE TABLE users (id INTEGER, username TEXT, display_name TEXT, password_hash TEXT, password_salt TEXT, role TEXT, is_active INTEGER, created_at TEXT, updated_at TEXT);
    CREATE TABLE students (id INTEGER, full_name TEXT, date_of_birth TEXT, parent_phone TEXT, address TEXT, notes TEXT, created_at TEXT, contact_phone TEXT, status TEXT, updated_at TEXT, grade_level INTEGER);
    CREATE TABLE classes (id INTEGER, name TEXT, description TEXT, monthly_fee_vnd INTEGER, is_active INTEGER, created_at TEXT, updated_at TEXT, grade_level INTEGER);
    CREATE TABLE sessions (id INTEGER, user_id INTEGER, token_hash TEXT, expires_at TEXT, created_at TEXT);
    CREATE TABLE class_teachers (class_id INTEGER, teacher_id INTEGER, assigned_at TEXT);
    CREATE TABLE enrollments (id INTEGER, class_id INTEGER, student_id INTEGER, status TEXT, joined_on TEXT, left_on TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE schedules (id INTEGER, class_id INTEGER, starts_at TEXT, ends_at TEXT, location TEXT, notes TEXT, created_by INTEGER, created_at TEXT, updated_at TEXT);
    CREATE TABLE attendance_records (id INTEGER, schedule_id INTEGER, enrollment_id INTEGER, status TEXT, note TEXT, recorded_at TEXT);
    CREATE TABLE grades (id INTEGER, enrollment_id INTEGER, title TEXT, score REAL, max_score REAL, assessed_at TEXT, note TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE payments (id INTEGER, enrollment_id INTEGER, billing_month TEXT, due_amount_vnd INTEGER, paid_amount_vnd INTEGER, status TEXT, paid_at TEXT, note TEXT, created_at TEXT, updated_at TEXT);
  `);
  const timestamp = "2026-01-01 00:00:00";
  sqlite.prepare("INSERT INTO users VALUES (1, 'admin', 'Quản lý', 'hash', 'salt', 'ADMIN', 1, ?, ?)").run(timestamp, timestamp);
  sqlite.prepare("INSERT INTO students VALUES (1, 'Nguyễn An', '2014-01-02', '', '', '', ?, '0901', 'ACTIVE', ?, 7)").run(timestamp, timestamp);
  sqlite.prepare("INSERT INTO classes VALUES (1, 'Toán 7', '', 500000, 1, ?, ?, 7)").run(timestamp, timestamp);
  sqlite.prepare("INSERT INTO sessions VALUES (1, 1, 'token-hash', '2030-01-01T00:00:00.000Z', ?)").run(timestamp);
  sqlite.prepare("INSERT INTO class_teachers VALUES (1, 1, ?)").run(timestamp);
  sqlite.prepare("INSERT INTO enrollments VALUES (1, 1, 1, 'ACTIVE', '2026-01-01', NULL, ?, ?)").run(timestamp, timestamp);
  sqlite.prepare("INSERT INTO schedules VALUES (1, 1, '2026-01-02T09:00:00', '2026-01-02T10:00:00', '', '', 1, ?, ?)").run(timestamp, timestamp);
  sqlite.prepare("INSERT INTO attendance_records VALUES (1, 1, 1, 'ABSENT', '', ?)").run(timestamp);
  sqlite.prepare("INSERT INTO grades VALUES (1, 1, 'Kiểm tra', 8, 10, '2026-01-02', '', ?, ?)").run(timestamp, timestamp);
  sqlite.prepare("INSERT INTO payments VALUES (1, 1, '2026-01', 500000, 200000, 'PARTIAL', '2026-01-05', '', ?, ?)").run(timestamp, timestamp);
  sqlite.close();
}

test("imports all SQLite tables, preserves values, and advances PostgreSQL identities", async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "student-db-migration-"));
  const sqlitePath = path.join(directory, "legacy.sqlite");
  createLegacyDatabase(sqlitePath);
  const db = await createTestDatabase();
  try {
    const counts = await migrateSqliteToPostgres(sqlitePath, db);
    assert.deepEqual(counts, {
      users: 1,
      students: 1,
      classes: 1,
      sessions: 1,
      class_teachers: 1,
      enrollments: 1,
      schedules: 1,
      attendance_records: 1,
      grades: 1,
      payments: 1,
    });
    const imported = await db.query(`SELECT u.is_active, s.full_name, c.monthly_fee_vnd, e.joined_on, p.paid_amount_vnd
      FROM users u CROSS JOIN students s CROSS JOIN classes c CROSS JOIN enrollments e CROSS JOIN payments p`);
    assert.deepEqual(imported.rows[0], {
      is_active: true,
      full_name: "Nguyễn An",
      monthly_fee_vnd: 500000,
      joined_on: "2026-01-01",
      paid_amount_vnd: 200000,
    });
    // Buổi vắng từ hệ thống cũ không được hiện lại là "cần báo phụ huynh".
    const attendance = await db.query("SELECT notified_at FROM attendance_records");
    assert.ok(attendance.rows[0].notified_at);
    const nextClass = await db.query("INSERT INTO classes(name) VALUES ('Văn 7') RETURNING id");
    assert.equal(nextClass.rows[0].id, 2);
    await assert.rejects(migrateSqliteToPostgres(sqlitePath, db), /not empty/);
    const users = await db.query("SELECT COUNT(*) AS count FROM users");
    assert.equal(users.rows[0].count, 1);
  } finally {
    await db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
