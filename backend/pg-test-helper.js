import { PGlite } from "@electric-sql/pglite";
import { initializeDatabase } from "./db.js";

class PGliteClient {
  constructor(database) {
    this.database = database;
  }

  async query(sql, values) {
    const result = await this.database.query(sql, values);
    const dateColumns = new Set(result.fields.filter((field) => field.dataTypeID === 1082).map((field) => field.name));
    return {
      ...result,
      rows: result.rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [
        key,
        dateColumns.has(key) && value instanceof Date ? value.toISOString().slice(0, 10)
          : dateColumns.has(key) && typeof value === "string" ? value.slice(0, 10)
            : value,
      ]))),
      rowCount: result.rowCount ?? result.affectedRows ?? result.rows.length,
    };
  }

  // Client thật của pg cũng có connect và báo lỗi này khi bị kết nối lại.
  async connect() {
    throw new Error("Client has already been connected. You cannot reuse a client.");
  }
}

class PGlitePool extends PGliteClient {
  lastRelease = Promise.resolve();

  // PGlite chỉ có một kết nối nên khóa dòng không chặn được transaction khác.
  // Cho các transaction chạy lần lượt, như khi chúng chờ nhau vì khóa trên PostgreSQL thật.
  async connect() {
    const previous = this.lastRelease;
    const client = new PGliteClient(this.database);
    this.lastRelease = new Promise((resolve) => { client.release = resolve; });
    await previous;
    return client;
  }

  async close() {
    await this.database.close();
  }
}

export async function createTestDatabase() {
  const database = new PGlite();
  const pool = new PGlitePool(database);
  await initializeDatabase(pool);
  return pool;
}
