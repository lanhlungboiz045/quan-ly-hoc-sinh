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

export function createApp(db) {
  const app = express();
  const store = createStore(db);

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

  app.use("/api", (req, res) => res.status(404).json({ error: "Không tìm thấy API." }));
  app.use((error, req, res, _next) => failure(res, error));
  return app;
}
