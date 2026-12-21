import express from "express";
import { createSession, expiredSessionCookie, hashSessionToken, sessionCookie, teacherClasses, verifyPassword } from "../auth.js";
import { wrap } from "../http.js";

function createLoginRateLimiter({ limit = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const attempts = new Map();
  let lastCleanup = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (now - lastCleanup >= windowMs) {
      for (const [key, entry] of attempts) {
        if (entry.resetAt <= now) attempts.delete(key);
      }
      lastCleanup = now;
    }

    const key = req.ip || req.socket.remoteAddress || "unknown";
    let entry = attempts.get(key);
    if (entry?.resetAt <= now) {
      attempts.delete(key);
      entry = undefined;
    }
    if (entry?.count >= limit) {
      res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: "Quá nhiều lần đăng nhập không thành công. Vui lòng thử lại sau." });
    }

    res.once("finish", () => {
      if (res.statusCode === 401) {
        if (!attempts.has(key) && attempts.size >= 10_000) {
          const oldestKey = attempts.keys().next().value;
          if (oldestKey !== undefined) attempts.delete(oldestKey);
        }
        const current = attempts.get(key);
        const nextEntry = current?.resetAt > Date.now()
          ? current
          : { count: 0, resetAt: Date.now() + windowMs };
        nextEntry.count += 1;
        attempts.set(key, nextEntry);
      } else if (res.statusCode < 400) {
        attempts.delete(key);
      }
    });
    return next();
  };
}

export function createAuthRouter(db, store) {
  const router = express.Router();
  const limitLoginAttempts = createLoginRateLimiter();

  router.post("/login", limitLoginAttempts, wrap(async (req, res) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const user = await store.findUserByUsername(username);
    const valid = await verifyPassword(password, user?.password_hash || "0".repeat(128), user?.password_salt || "classroom-login-dummy-salt");
    if (!user || !user.is_active || !valid) return res.status(401).json({ error: "Tên đăng nhập hoặc mật khẩu không đúng." });
    const session = await createSession(db, user.id);
    res.set("Set-Cookie", sessionCookie(session.token, { secure: req.secure || req.get("x-forwarded-proto") === "https" }));
    res.json({
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        role: user.role,
        ...(user.role === "TEACHER" ? { classes: await teacherClasses(db, user.id) } : {}),
      },
    });
  }));

  router.post("/logout", wrap(async (req, res) => {
    if (req.sessionToken) await store.revokeSessionTokenHash(hashSessionToken(req.sessionToken));
    res.set("Set-Cookie", expiredSessionCookie({ secure: req.secure || req.get("x-forwarded-proto") === "https" }));
    res.status(204).end();
  }));
  router.get("/me", (req, res) => res.json({ user: req.user }));

  return router;
}
