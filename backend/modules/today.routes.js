import express from "express";
import { wrap } from "../http.js";

export function createTodayRouter(store) {
  const router = express.Router();
  router.get("/", wrap(async (req, res) => res.json(await store.todayOverview({ teacherId: req.user.role === "TEACHER" ? req.user.id : undefined }))));
  return router;
}
