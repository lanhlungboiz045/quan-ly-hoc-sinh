import Database from "better-sqlite3";
import { pathToFileURL } from "node:url";
import { createDatabase, initializeDatabase, withTransaction } from "./db.js";

const tables = [
  { name: "users", columns: ["id", "username", "display_name", "password_hash", "password_salt", "role", "is_active", "created_at", "updated_at"], booleans: ["is_active"] },
  { name: "students", columns: ["id", "full_name", "date_of_birth", "parent_phone", "address", "notes", "created_at", "contact_phone", "status", "updated_at", "grade_level"], optionalColumns: ["call_name", "gender", "school_class", "school_name", "parent_name", "registered_subjects"] },
  { name: "classes", columns: ["id", "name", "description", "monthly_fee_vnd", "is_active", "created_at", "updated_at", "grade_level"], booleans: ["is_active"] },
  { name: "sessions", columns: ["id", "user_id", "token_hash", "expires_at", "created_at"] },
  { name: "class_teachers", columns: ["class_id", "teacher_id", "assigned_at"] },
  { name: "enrollments", columns: ["id", "class_id", "student_id", "status", "joined_on", "left_on", "created_at", "updated_at"] },
  { name: "schedules", columns: ["id", "class_id", "starts_at", "ends_at", "location", "notes", "created_by", "created_at", "updated_at"] },
  { name: "attendance_records", columns: ["id", "schedule_id", "enrollment_id", "status", "note", "recorded_at"] },
  { name: "grades", columns: ["id", "enrollment_id", "title", "score", "max_score", "assessed_at", "note", "created_at", "updated_at"] },
  { name: "payments", columns: ["id", "enrollment_id", "billing_month", "due_amount_vnd", "paid_amount_vnd", "status", "paid_at", "note", "created_at", "updated_at"] },
];

export async function migrateSqliteToPostgres(sqlitePath, postgresPool) {
  const sqlite = new Database(sqlitePath, { readonly: true, fileMustExist: true });
  try {
    const sourceTables = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    for (const { name } of tables) {
      if (!sourceTables.has(name)) throw new Error(`SQLite database is missing required table: ${name}`);
    }

    return await withTransaction(postgresPool, async (client) => {
      for (const { name } of tables) {
        const result = await client.query(`SELECT COUNT(*) AS count FROM "${name}"`);
        if (result.rows[0].count > 0) throw new Error(`PostgreSQL table "${name}" is not empty; migration stopped without changing data.`);
      }

      const counts = {};
      for (const table of tables) {
        const { name, booleans = [], optionalColumns = [] } = table;
        const existingColumns = new Set(sqlite.prepare(`PRAGMA table_info("${name}")`).all().map((column) => column.name));
        const columns = [...table.columns, ...optionalColumns.filter((column) => existingColumns.has(column))];
        const rows = sqlite.prepare(`SELECT ${columns.map((column) => `"${column}"`).join(", ")} FROM "${name}"`).all();
        const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
        const insert = `INSERT INTO "${name}" (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${placeholders})`;
        for (const row of rows) {
          const values = columns.map((column) => booleans.includes(column) ? Boolean(row[column]) : row[column]);
          await client.query(insert, values);
        }
        counts[name] = rows.length;
      }
      // Buổi vắng nhập từ hệ thống cũ coi như đã báo phụ huynh.
      await client.query("UPDATE attendance_records SET notified_at = CURRENT_TIMESTAMP WHERE status = 'ABSENT'");

      for (const { name } of tables.filter((table) => table.columns.includes("id"))) {
        await client.query(`SELECT setval(pg_get_serial_sequence('${name}', 'id'),
          GREATEST(COALESCE(MAX(id), 1), 1), COUNT(*) > 0) FROM "${name}"`);
      }
      return counts;
    });
  } finally {
    sqlite.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sqlitePath = process.argv[2] || process.env.SQLITE_MIGRATION_FILE;
  if (!sqlitePath) {
    console.error("Usage: node migrate-sqlite.js <path-to-data.sqlite>");
    process.exitCode = 1;
  } else {
    const pool = createDatabase();
    try {
      await initializeDatabase(pool);
      const counts = await migrateSqliteToPostgres(sqlitePath, pool);
      console.log("SQLite data migration complete:");
      for (const [table, count] of Object.entries(counts)) console.log(`- ${table}: ${count}`);
    } catch (error) {
      console.error("SQLite data migration failed:", error.message);
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  }
}
