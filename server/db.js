import Database from "better-sqlite3";

export function createDatabase(filename) {
  const db = new Database(filename);

  db.exec(`
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL CHECK(length(trim(full_name)) > 0),
      date_of_birth TEXT,
      parent_phone TEXT,
      address TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  return db;
}
