import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./app.js";
import { createDatabase, initializeDatabase } from "./db.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export async function startServer() {
  const db = createDatabase();
  try {
    await initializeDatabase(db);
  } catch (error) {
    await db.end();
    throw error;
  }

  const app = createApp(db);
  const frontendDist = path.join(dirname, "..", "frontend", "dist");
  if (existsSync(frontendDist)) {
    app.use("/assets", express.static(path.join(frontendDist, "assets"), { maxAge: "1y", immutable: true }));
    app.use(express.static(frontendDist, {
      setHeaders(res, filePath) {
        if (path.basename(filePath) === "index.html") {
          res.set("Cache-Control", "no-cache");
        }
      },
    }));
    app.get(/.*/, (req, res) => {
      res.set("Cache-Control", "no-cache");
      res.sendFile(path.join(frontendDist, "index.html"));
    });
  }
  const port = Number(process.env.PORT) || 3001;
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(port, () => resolve(listener));
    listener.once("error", reject);
  });
  console.log(`Student API listening on port ${port}`);

  const shutdown = () => {
    server.close((error) => {
      if (error) {
        console.error("HTTP server shutdown failed:", error);
        process.exitCode = 1;
      }
      db.end().catch((dbError) => {
        console.error("Database pool shutdown failed:", dbError);
        process.exitCode = 1;
      });
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  return { app, db, server };
}

const invokedPath = process.argv[1] && path.resolve(process.argv[1]);
if (invokedPath === fileURLToPath(import.meta.url)) {
  startServer().catch((error) => {
    console.error("Failed to start server:", error);
    process.exitCode = 1;
  });
}
