import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./app.js";
import { createDatabase } from "./db.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));
function resolveDatabasePath(value) {
  if (!value) return path.join(dirname, "data.sqlite");
  if (path.isAbsolute(value)) return path.resolve(value);

  const candidates = [
    path.resolve(process.cwd(), value),
    path.resolve(dirname, "..", value),
    path.resolve(dirname, value),
  ];
  const existing = candidates.find((candidate) => existsSync(candidate));
  if (existing) return existing;

  return candidates.find((candidate) => existsSync(path.dirname(candidate))) || candidates[0];
}
const databasePath = resolveDatabasePath(process.env.DATABASE_PATH);
const db = createDatabase(databasePath);
const app = createApp(db);
const frontendDist = path.join(dirname, "..", "frontend", "dist");
if (existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get(/.*/, (req, res) => res.sendFile(path.join(frontendDist, "index.html")));
}
const port = Number(process.env.PORT) || 3001;

app.listen(port, () => console.log(`Student API listening on http://localhost:${port}`));
