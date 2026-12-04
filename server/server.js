import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./app.js";
import { createDatabase } from "./db.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const db = createDatabase(path.join(dirname, "data.sqlite"));
const app = createApp(db);
const clientDist = path.join(dirname, "..", "client", "dist");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/.*/, (req, res) => res.sendFile(path.join(clientDist, "index.html")));
}
const port = Number(process.env.PORT) || 3001;

app.listen(port, () => console.log(`Student API listening on http://localhost:${port}`));
