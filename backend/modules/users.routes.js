import express from "express";
import { hashPassword, requireAdmin } from "../auth.js";
import { badRequest, requireIntId, requiredString, wrap } from "../http.js";

export function createUsersRouter(db, store) {
  const router = express.Router();
  router.use(requireAdmin);
  router.get("/", wrap(async (req, res) => res.json((await store.listUsers()).filter((user) => user.role === "TEACHER"))));
  router.post("/", wrap(async (req, res) => {
    const username = requiredString(req.body?.username, "Tên đăng nhập");
    const displayName = requiredString(req.body?.display_name, "Tên hiển thị");
    const password = requiredString(req.body?.password, "Mật khẩu");
    if (username.length < 3 || password.length < 10) throw badRequest("Tên đăng nhập cần ít nhất 3 ký tự, mật khẩu ít nhất 10 ký tự.");
    const credentials = await hashPassword(password);
    res.status(201).json(await store.createUser({ username, displayName, passwordHash: credentials.hash, passwordSalt: credentials.salt, role: "TEACHER" }));
  }));
  router.patch("/:id", wrap(async (req, res) => {
    const id = requireIntId(req.params.id, "Giáo viên");
    const existing = await store.getUser(id);
    if (!existing || existing.role !== "TEACHER") return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    let credentials = {};
    if (req.body?.password) {
      if (String(req.body.password).length < 10) throw badRequest("Mật khẩu cần ít nhất 10 ký tự.");
      const hashed = await hashPassword(req.body.password);
      credentials = { passwordHash: hashed.hash, passwordSalt: hashed.salt };
    }
    res.json(await store.updateTeacher(id, { username: requiredString(req.body?.username, "Tên đăng nhập"), displayName: requiredString(req.body?.display_name, "Tên hiển thị"), ...credentials }));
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
    const password = requiredString(req.body?.password, "Mật khẩu");
    if (password.length < 10) throw badRequest("Mật khẩu cần ít nhất 10 ký tự.");
    const credentials = await hashPassword(password);
    const user = await store.resetPassword(id, { passwordHash: credentials.hash, passwordSalt: credentials.salt });
    if (!user) return res.status(404).json({ error: "Không tìm thấy giáo viên." });
    res.json(user);
  }));
  return router;
}
