import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { createDatabase } from "../db.js";

const tables = ["schema_migrations", "users", "sessions", "students", "classes", "class_teachers", "enrollments", "schedules", "attendance_records", "grades", "payments"];

test("creates classroom schema with foreign keys enabled", () => {
  const db = createDatabase(":memory:");
  const actual = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name);
  for (const table of tables) assert.ok(actual.includes(table), `missing ${table}`);
  assert.equal(db.pragma("foreign_keys", { simple: true }), 1);
  assert.throws(() => db.prepare("INSERT INTO sessions(user_id, token_hash, expires_at) VALUES (999, 'x', '2030-01-01T00:00:00.000Z')").run());
  db.close();
});

test("upgrades legacy student records and runs migrations once", () => {
  const directory = mkdtempSync(path.join(process.cwd(), ".classroom-db-test-"));
  const filename = path.join(directory, "legacy.sqlite");
  const legacy = new Database(filename);
  legacy.exec(`CREATE TABLE students (id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT NOT NULL, date_of_birth TEXT, parent_phone TEXT, address TEXT, notes TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  legacy.prepare("INSERT INTO students(id, full_name, date_of_birth, parent_phone, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(42, "Nguyễn An", "2012-02-01", "0901", "Hà Nội", "Ghi chú", "2024-01-02 03:04:05");
  legacy.close();

  let db;
  try {
    db = createDatabase(filename);
    const student = db.prepare("SELECT * FROM students WHERE id = 42").get();
    assert.equal(student.full_name, "Nguyễn An");
    assert.equal(student.date_of_birth, "2012-02-01");
    assert.equal(student.contact_phone, "0901");
    assert.equal(student.address, "Hà Nội");
    assert.equal(student.notes, "Ghi chú");
    assert.equal(student.created_at, "2024-01-02 03:04:05");
    assert.equal(student.updated_at, "2024-01-02 03:04:05");
    assert.equal(student.status, "ACTIVE");
    assert.equal(student.grade_level, null);
    assert.deepEqual(db.prepare("SELECT version FROM schema_migrations ORDER BY version").all().map((row) => row.version), [1, 2, 3, 4, 5, 6]);
    assert.throws(() => db.prepare("INSERT INTO students(full_name, grade_level) VALUES ('Học sinh ngoài THCS', 5)").run());
    assert.throws(() => db.prepare("INSERT INTO classes(name, grade_level) VALUES ('Lớp ngoài THCS', 10)").run());
    db.close();
    db = undefined;

    db = createDatabase(filename);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get().count, 6);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM students").get().count, 1);
  } finally {
    db?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
