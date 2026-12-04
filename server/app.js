import express from "express";

const fields = ["full_name", "date_of_birth", "parent_phone", "address", "notes"];
const select = "id, full_name, date_of_birth, parent_phone, address, notes, created_at";

function payload(body = {}) {
  return Object.fromEntries(fields.map((field) => [field, typeof body[field] === "string" ? body[field].trim() : ""]));
}

export function createApp(db) {
  const app = express();
  app.use(express.json());

  app.get("/api/students", (req, res) => {
    const q = String(req.query.q || "").trim();
    const rows = db.prepare(`SELECT ${select} FROM students ORDER BY full_name, id`).all();
    // ponytail: in-memory filtering suits one teacher's small local list; add normalized indexed search columns for large lists.
    const needle = q.toLocaleLowerCase("vi");
    res.json(q ? rows.filter((student) => student.full_name.toLocaleLowerCase("vi").includes(needle) || student.parent_phone.includes(q)) : rows);
  });

  app.post("/api/students", (req, res) => {
    const student = payload(req.body);
    if (!student.full_name) return res.status(400).json({ error: "Họ tên là bắt buộc." });
    const result = db.prepare(`INSERT INTO students (${fields.join(", ")}) VALUES (@full_name, @date_of_birth, @parent_phone, @address, @notes)`).run(student);
    res.status(201).json(db.prepare(`SELECT ${select} FROM students WHERE id = ?`).get(result.lastInsertRowid));
  });

  app.put("/api/students/:id", (req, res) => {
    const student = payload(req.body);
    if (!student.full_name) return res.status(400).json({ error: "Họ tên là bắt buộc." });
    const result = db.prepare(`UPDATE students SET full_name = @full_name, date_of_birth = @date_of_birth, parent_phone = @parent_phone, address = @address, notes = @notes WHERE id = @id`).run({ ...student, id: req.params.id });
    if (!result.changes) return res.status(404).json({ error: "Không tìm thấy học sinh." });
    res.json(db.prepare(`SELECT ${select} FROM students WHERE id = ?`).get(req.params.id));
  });

  app.delete("/api/students/:id", (req, res) => {
    const result = db.prepare("DELETE FROM students WHERE id = ?").run(req.params.id);
    if (!result.changes) return res.status(404).json({ error: "Không tìm thấy học sinh." });
    res.status(204).end();
  });

  return app;
}
