import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestDatabase } from "../pg-test-helper.js";
import { assertDemoSeedAllowed, resetDemoDatabase, seedDemo } from "../seed-demo.js";

const url = "postgresql://owner.ref:secret-password@db.example.com:5432/school";
const target = "owner.ref@db.example.com/school";

test("seeds demo data once and can reseed after a reset", async () => {
  const db = await createTestDatabase();
  try {
    const result = await seedDemo(db);
    assert.equal(result.admin.username, "demo-admin");
    assert.ok(result.students > 0);
    const students = await db.query("SELECT COUNT(*) AS count FROM students");
    assert.equal(students.rows[0].count, result.students);

    await assert.rejects(seedDemo(db), /Database đã có dữ liệu/);
    await resetDemoDatabase(db);
    const again = await seedDemo(db);
    assert.equal(again.students, result.students);
  } finally {
    await db.close();
  }
});

test("refuses to seed or reset demo data in production", () => {
  for (const args of [[], ["--reset"], ["--reset", `--confirm=${target}`]]) {
    assert.throws(() => assertDemoSeedAllowed({ args, env: { NODE_ENV: "production", DATABASE_URL: url } }), /production/);
  }
});

test("reset requires confirming the exact database without leaking its password", () => {
  const env = { DATABASE_URL: url };
  for (const args of [["--reset"], ["--reset", "--confirm=school"], ["--reset", "--confirm="]]) {
    assert.throws(
      () => assertDemoSeedAllowed({ args, env }),
      (error) => error.message.includes(`--confirm=${target}`) && !error.message.includes("secret-password"),
    );
  }
  assert.doesNotThrow(() => assertDemoSeedAllowed({ args: ["--reset", `--confirm=${target}`], env }));
  assert.doesNotThrow(() => assertDemoSeedAllowed({ args: [], env }));
});
