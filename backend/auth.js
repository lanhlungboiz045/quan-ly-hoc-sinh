import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 64);
  return { hash: key.toString("hex"), salt };
}

export async function verifyPassword(password, stored, legacySalt) {
  const hash = typeof stored === "object" ? stored?.hash : stored;
  const salt = typeof stored === "object" ? stored?.salt : legacySalt;
  if (typeof password !== "string" || typeof hash !== "string" || typeof salt !== "string") return false;
  const expected = Buffer.from(hash, "hex");
  if (!expected.length) return false;
  const actual = await scrypt(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(db, userId, { now = Date.now(), durationMs = SESSION_TTL_MS } = {}) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(now + durationMs).toISOString();
  await db.query("INSERT INTO sessions(user_id, token_hash, expires_at) VALUES ($1, $2, $3)", [userId, hashSessionToken(token), expiresAt]);
  return { token, expiresAt };
}

export async function findSessionUser(db, token, now = Date.now()) {
  if (typeof token !== "string") return undefined;
  const result = await db.query(`
    SELECT users.id, users.username, users.display_name, users.role, users.is_active, sessions.expires_at
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = $1
  `, [hashSessionToken(token)]);
  const session = result.rows[0];
  if (!session || !session.is_active || Date.parse(session.expires_at) <= now) return undefined;
  return { id: session.id, username: session.username, display_name: session.display_name, role: session.role };
}

export async function destroySession(db, token) {
  if (typeof token !== "string") return 0;
  const result = await db.query("DELETE FROM sessions WHERE token_hash = $1", [hashSessionToken(token)]);
  return result.rowCount;
}

export function sessionCookie(token, { secure = false, maxAgeSeconds = SESSION_TTL_MS / 1000 } = {}) {
  return `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`;
}

export function expiredSessionCookie({ secure = false } = {}) {
  return `sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? "; Secure" : ""}`;
}

function cookieValue(header, name) {
  for (const part of String(header || "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return "";
}

export function requireUser(db, { now = Date.now } = {}) {
  return async (req, res, next) => {
    const token = cookieValue(req.headers.cookie, "sid");
    if (!/^[a-f\d]{64}$/i.test(token)) return res.status(401).json({ error: "Vui lòng đăng nhập." });
    const result = await db.query(`
      SELECT sessions.id AS session_id, sessions.expires_at, users.id, users.username,
             users.display_name, users.role, users.is_active
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = $1
    `, [hashSessionToken(token)]);
    const session = result.rows[0];
    if (!session || !session.is_active || Date.parse(session.expires_at) <= now()) {
      if (session) await db.query("DELETE FROM sessions WHERE id = $1", [session.session_id]);
      return res.status(401).json({ error: "Phiên đăng nhập không còn hợp lệ." });
    }
    req.user = { id: session.id, username: session.username, display_name: session.display_name, role: session.role };
    req.sessionToken = token;
    if (session.role === "TEACHER") {
      req.user.classes = await teacherClasses(db, session.id);
    }
    return next();
  };
}

// Lớp đang mở mà giáo viên được phân công — dùng cả khi đăng nhập và khi gia hạn phiên.
export async function teacherClasses(db, teacherId) {
  const result = await db.query(`SELECT classes.id, classes.name FROM class_teachers
    JOIN classes ON classes.id = class_teachers.class_id
    WHERE class_teachers.teacher_id = $1 AND classes.is_active = TRUE ORDER BY classes.name`, [teacherId]);
  return result.rows;
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "ADMIN") return res.status(403).json({ error: "Bạn không có quyền thực hiện thao tác này." });
  return next();
}
