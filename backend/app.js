import express from "express";
import compression from "compression";
import { requireUser } from "./auth.js";
import { failure } from "./http.js";
import { createStore } from "./store.js";
import { createAuthRouter } from "./modules/auth.routes.js";
import { createStudentsRouter } from "./modules/students.routes.js";
import { createUsersRouter } from "./modules/users.routes.js";
import { createClassesRouter } from "./modules/classes.routes.js";
import { createEnrollmentsRouter } from "./modules/enrollments.routes.js";
import { createSchedulesRouter } from "./modules/schedules.routes.js";
import { createAttendanceRouter } from "./modules/attendance.routes.js";
import { createGradesRouter } from "./modules/grades.routes.js";
import { createPaymentsRouter } from "./modules/payments.routes.js";
import { createReportsRouter } from "./modules/reports.routes.js";
import { createTodayRouter } from "./modules/today.routes.js";

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

function resolveTrustProxy(option) {
  if (option !== undefined) return option;
  if (process.env.TRUST_PROXY !== undefined) {
    return process.env.TRUST_PROXY !== "0" && process.env.TRUST_PROXY !== "false";
  }
  return process.env.NODE_ENV === "production";
}

export function createApp(db, options = {}) {
  const app = express();
  const store = createStore(db, { today: options.today, now: options.now });

  app.disable("x-powered-by");
  if (resolveTrustProxy(options.trustProxy)) app.set("trust proxy", 1);

  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": CONTENT_SECURITY_POLICY,
    });
    next();
  });

  app.use(compression());
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/auth", (req, res, next) => {
    if (req.path === "/login" && req.method === "POST") return next();
    return requireUser(db)(req, res, next);
  }, createAuthRouter(db, store));

  app.use("/api", requireUser(db));

  app.use("/api/students", createStudentsRouter(db, store));
  app.use("/api/users", createUsersRouter(db, store));
  app.use("/api/classes", createClassesRouter(db, store));
  app.use("/api/enrollments", createEnrollmentsRouter(db, store));
  app.use("/api/schedules", createSchedulesRouter(db, store));
  app.use("/api/attendance", createAttendanceRouter(db, store));
  app.use("/api/grades", createGradesRouter(db, store));
  app.use("/api/payments", createPaymentsRouter(db, store));
  app.use("/api/reports", createReportsRouter(db, store));
  app.use("/api/today", createTodayRouter(store));

  app.use("/api", (req, res) => res.status(404).json({ error: "Không tìm thấy API." }));
  app.use((error, req, res, _next) => failure(res, error));
  return app;
}
