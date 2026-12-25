import express from "express";
import { hashPassword, requireAdmin } from "../auth.js";
import { requireIntId, validated, wrap } from "../http.js";

export function createUsersRouter(db, store) {
  const router = express.Router();
  router.use(requireAdmin);
  router.get("/", wrap(async (req, res) => res.json((await store.listUsers()).filter((user) => user.role === "TEACHER"))));
  router.post("/", wrap(async (req, res) => {
    const { username, display_name: displayName, password } = validated("users", req.body);
    const credentials = await hashPassword(password);
    res.status(201).json(await store.createUser({ username, displayName, passwordHash: credentials.hash, passwordSalt: credentials.salt, role: "TEACHER" }));
  }));
  router.patch("/:id", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Giáo viên");
    const existing = await store.getUser(id);
    if (!existing || existing.role !== "TEACHER") return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    // Tên cũ chưa đúng quy tắc vẫn dùng được cho tới khi đổi; mật khẩu trống nghĩa là không đổi.
    const changesPassword = ![undefined, null, ""].includes(req.body?.password);
    const data = validated("users", req.body, {
      skip: (key) => (key === "password" ? !changesPassword : req.body?.[key] === existing[key]),
    });
    let credentials = {};
    if (changesPassword) {
      const hashed = await hashPassword(data.password);
      credentials = { passwordHash: hashed.hash, passwordSalt: hashed.salt };
    }
    res.json(await store.updateTeacher(id, { username: data.username, displayName: data.display_name, ...credentials }));
  }));
  router.post("/:id/unlock", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Giáo viên");
    const existing = await store.getUser(id);
    if (!existing || existing.role !== "TEACHER") return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    const user = await store.setUserActive(id, true);
    res.json(user);
  }));
  router.post("/:id/lock", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Giáo viên");
    const existing = await store.getUser(id);
    if (!existing || existing.role !== "TEACHER") return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    const user = await store.setUserActive(id, false);
    res.json(user);
  }));
  router.post("/:id/reset-password", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Giáo viên");
    const { password } = validated("users", req.body, { fields: ["password"] });
    const credentials = await hashPassword(password);
    const user = await store.resetPassword(id, { passwordHash: credentials.hash, passwordSalt: credentials.salt });
    if (!user) return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    res.json(user);
  }));
  return router;
}
