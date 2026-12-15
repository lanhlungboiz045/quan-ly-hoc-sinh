import Database from "better-sqlite3";

const migrations = [
  `
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL CHECK(length(trim(full_name)) > 0),
      date_of_birth TEXT,
      parent_phone TEXT,
      address TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `,
  `
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(username)) >= 3),
      display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'TEACHER')),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(name)) > 0),
      description TEXT NOT NULL DEFAULT '',
      monthly_fee_vnd INTEGER NOT NULL DEFAULT 0 CHECK(monthly_fee_vnd >= 0),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE class_teachers (
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (class_id, teacher_id)
    );
    CREATE TABLE enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
      joined_on TEXT NOT NULL,
      left_on TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK(left_on IS NULL OR left_on >= joined_on)
    );
    CREATE UNIQUE INDEX one_active_enrollment_per_class ON enrollments(class_id, student_id) WHERE status = 'ACTIVE';
    CREATE TABLE schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK(ends_at > starts_at)
    );
    CREATE TABLE attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_id INTEGER NOT NULL REFERENCES schedules(id) ON DELETE RESTRICT,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE RESTRICT,
      status TEXT NOT NULL CHECK(status IN ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED')),
      note TEXT NOT NULL DEFAULT '',
      recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (schedule_id, enrollment_id)
    );
    CREATE TABLE grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE RESTRICT,
      title TEXT NOT NULL CHECK(length(trim(title)) > 0),
      score REAL NOT NULL CHECK(score >= 0),
      max_score REAL NOT NULL CHECK(max_score > 0),
      assessed_at TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK(score <= max_score)
    );
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE RESTRICT,
      billing_month TEXT NOT NULL CHECK(billing_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
      due_amount_vnd INTEGER NOT NULL CHECK(due_amount_vnd >= 0),
      paid_amount_vnd INTEGER NOT NULL DEFAULT 0 CHECK(paid_amount_vnd >= 0),
      status TEXT NOT NULL CHECK(status IN ('UNPAID', 'PARTIAL', 'PAID')),
      paid_at TEXT,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (enrollment_id, billing_month),
      CHECK(paid_amount_vnd <= due_amount_vnd)
    );
  `,
  `
    ALTER TABLE students ADD COLUMN contact_phone TEXT;
    ALTER TABLE students ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE'));
    ALTER TABLE students ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
    UPDATE students SET contact_phone = COALESCE(NULLIF(contact_phone, ''), parent_phone, '');
    UPDATE students SET updated_at = created_at WHERE updated_at = '';
    CREATE TRIGGER students_updated_at_insert
    AFTER INSERT ON students
    WHEN NEW.updated_at = ''
    BEGIN
      UPDATE students SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
    END;
  `,
  `
    UPDATE schedules SET starts_at = replace(datetime(starts_at, 'localtime'), ' ', 'T') WHERE starts_at LIKE '%Z';
    UPDATE schedules SET ends_at = replace(datetime(ends_at, 'localtime'), ' ', 'T') WHERE ends_at LIKE '%Z';
  `,
  `
    ALTER TABLE students ADD COLUMN grade_level INTEGER CHECK(grade_level IS NULL OR grade_level BETWEEN 1 AND 12);
    ALTER TABLE classes ADD COLUMN grade_level INTEGER CHECK(grade_level IS NULL OR grade_level BETWEEN 1 AND 12);
  `,
  `
    UPDATE students SET grade_level = NULL WHERE grade_level IS NOT NULL AND grade_level NOT BETWEEN 6 AND 9;
    UPDATE classes SET grade_level = NULL WHERE grade_level IS NOT NULL AND grade_level NOT BETWEEN 6 AND 9;
    CREATE TRIGGER students_grade_level_scope_insert
    BEFORE INSERT ON students
    WHEN NEW.grade_level IS NOT NULL AND NEW.grade_level NOT BETWEEN 6 AND 9
    BEGIN
      SELECT RAISE(ABORT, 'Khối phải từ 6 đến 9.');
    END;
    CREATE TRIGGER students_grade_level_scope_update
    BEFORE UPDATE OF grade_level ON students
    WHEN NEW.grade_level IS NOT NULL AND NEW.grade_level NOT BETWEEN 6 AND 9
    BEGIN
      SELECT RAISE(ABORT, 'Khối phải từ 6 đến 9.');
    END;
    CREATE TRIGGER classes_grade_level_scope_insert
    BEFORE INSERT ON classes
    WHEN NEW.grade_level IS NOT NULL AND NEW.grade_level NOT BETWEEN 6 AND 9
    BEGIN
      SELECT RAISE(ABORT, 'Khối phải từ 6 đến 9.');
    END;
    CREATE TRIGGER classes_grade_level_scope_update
    BEFORE UPDATE OF grade_level ON classes
    WHEN NEW.grade_level IS NOT NULL AND NEW.grade_level NOT BETWEEN 6 AND 9
    BEGIN
      SELECT RAISE(ABORT, 'Khối phải từ 6 đến 9.');
    END;
  `,
];

export function createDatabase(filename) {
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
  const applied = new Set(db.prepare("SELECT version FROM schema_migrations").all().map((row) => row.version));
  migrations.forEach((sql, index) => {
    const version = index + 1;
    if (applied.has(version)) return;
    db.transaction(() => {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations(version) VALUES (?)").run(version);
    })();
  });
  return db;
}
