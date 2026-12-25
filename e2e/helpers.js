import net from "node:net";
import path from "node:path";
import express from "express";
import process from "node:process";
import { createApp } from "../backend/app.js";
import { createTestDatabase } from "../backend/pg-test-helper.js";
import { seedAdmin } from "../backend/seed-admin.js";

export const adminCredentials = {
  username: "e2e-admin",
  password: "e2e-local-password-2026",
};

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

export async function createE2eEnvironment() {
  const db = await createTestDatabase();
  let server;

  try {
    await seedAdmin(db, {
      INITIAL_ADMIN_USERNAME: adminCredentials.username,
      INITIAL_ADMIN_PASSWORD: adminCredentials.password,
      INITIAL_ADMIN_NAME: "Quản trị viên E2E",
    });
    const port = await availablePort();
    const baseURL = `http://127.0.0.1:${port}`;
    const app = createApp(db);
    const frontendDist = path.join(process.cwd(), "frontend", "dist");
    app.use(express.static(frontendDist));
    app.get(/.*/, (req, res) => res.sendFile(path.join(frontendDist, "index.html")));
    server = app.listen(port, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    return {
      baseURL,
      async cleanup() {
        await new Promise((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
          // Chrome có thể còn giữ kết nối mở sẵn, làm server.close chờ mãi.
          server.closeAllConnections();
        });
        await db.close();
      },
    };
  } catch (error) {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    await db.close();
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
