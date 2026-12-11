import express from "express";
import { createSession, expiredSessionCookie, hashSessionToken, sessionCookie, teacherClasses, verifyPassword } from "../auth.js";
import { wrap } from "../http.js";

export function createAuthRouter(db, store) {
  const router = express.Router();

  router.post("/login", wrap(async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const user = store.findUserByUsername(username);
    const valid = await verifyPassword(password, user?.password_hash || "0".repeat(128), user?.password_salt || "classroom-login-dummy-salt");
    if (!user || !user.is_active || !valid) return res.status(401).json({ error: "Tên đăng nhập hoặc mật khẩu không đúng." });
    const session = createSession(db, user.id);
    res.set("Set-Cookie", sessionCookie(session.token, { secure: req.secure || req.get("x-forwarded-proto") === "https" }));
    res.json({
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        role: user.role,
        ...(user.role === "TEACHER" ? { classes: teacherClasses(db, user.id) } : {}),
      },
    });
  }));

  router.post("/logout", (req, res) => {
    if (req.sessionToken) store.revokeSessionTokenHash(hashSessionToken(req.sessionToken));
    res.set("Set-Cookie", expiredSessionCookie({ secure: req.secure || req.get("x-forwarded-proto") === "https" }));
    res.status(204).end();
  });
  router.get("/me", (req, res) => res.json({ user: req.user }));

  return router;
}
