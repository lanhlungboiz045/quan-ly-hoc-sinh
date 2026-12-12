import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { createDatabase } from "../backend/db.js";
import { seedAdmin } from "../backend/seed-admin.js";

export const adminCredentials = {
  username: "e2e-admin",
  password: "e2e-local-password-2026",
};

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGTERM");
  await Promise.race([exited, delay(5_000)]);
  if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  await exited;
}

async function availablePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return port;
}

async function createTemporaryDatabase(databasePath) {
  const db = createDatabase(databasePath);
  try {
    await seedAdmin(db, {
      INITIAL_ADMIN_USERNAME: adminCredentials.username,
      INITIAL_ADMIN_PASSWORD: adminCredentials.password,
      INITIAL_ADMIN_NAME: "Quản trị viên E2E",
    });
  } finally {
    db.close();
  }
}

export async function createE2eEnvironment() {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "quan-ly-hoc-sinh-e2e-"));
  const databasePath = path.join(tempDir, "data.sqlite");
  let child;

  try {
    await createTemporaryDatabase(databasePath);
    const port = await availablePort();
    const baseURL = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, [path.join(process.cwd(), "backend", "server.js")], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: databasePath, PORT: String(port) },
      stdio: "inherit",
    });
    let spawnError;
    child.once("error", (error) => {
      spawnError = error;
    });

    const deadline = Date.now() + 15_000;
    let lastError;
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null) throw new Error(`E2E server exited with code ${child.exitCode}.`);
      try {
        const response = await globalThis.fetch(baseURL);
        if (response.ok) {
          return {
            baseURL,
            databasePath,
            async cleanup() {
              await stopChild(child);
              await rm(tempDir, { recursive: true, force: true });
            },
          };
        }
      } catch (error) {
        lastError = error;
      }
      await delay(100);
    }
    throw new Error(`E2E server did not become ready: ${lastError?.message || "startup timed out"}`);
  } catch (error) {
    await stopChild(child);
    await rm(tempDir, { recursive: true, force: true });
    throw error;
  }
}

export async function login(page, baseURL, credentials = adminCredentials, expectedHeading = "Tổng quan") {
  await page.goto(baseURL);
  await page.getByRole("textbox", { name: "Tên đăng nhập", exact: true }).fill(credentials.username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.getByRole("heading", { name: expectedHeading }).waitFor();
}

export async function api(page, method, endpoint, body) {
  const response = await page.request.fetch(new globalThis.URL(endpoint, page.url()).toString(), {
    method,
    data: body,
    headers: body ? { "content-type": "application/json" } : undefined,
  });
  const text = await response.text();
  if (!response.ok()) throw new Error(`${method} ${endpoint} failed (${response.status()}): ${text}`);
  return text ? JSON.parse(text) : null;
}

export async function createStudentFixture(page, name) {
  return api(page, "POST", "/api/students", { full_name: name });
}

export async function createClassFixture(page, name, fee = 0) {
  return api(page, "POST", "/api/classes", {
    name,
    monthly_fee_vnd: fee,
  });
}

export async function enrollFixture(page, classId, studentId) {
  const date = new Date();
  const joinedOn = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return api(page, "POST", "/api/enrollments", {
    class_id: classId,
    student_id: studentId,
    joined_on: joinedOn,
  });
}

export async function createScheduleFixture(page, classId) {
  const date = new Date();
  const datePart = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return api(page, "POST", "/api/schedules", {
    class_id: classId,
    starts_at: `${datePart}T19:00:00`,
    ends_at: `${datePart}T20:00:00`,
    location: "Phòng E2E",
  });
}
