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

export async function login(page, baseURL, credentials = adminCredentials, expectedHeading = "Hôm nay") {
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

export async function createTeacherFixture(page, username, displayName, classIds = []) {
  const credentials = { username, password: "teacher-local-password-2026" };
  const teacher = await api(page, "POST", "/api/users", { ...credentials, display_name: displayName });
  for (const classId of classIds) {
    await api(page, "PUT", `/api/classes/${classId}/teachers`, { teacher_ids: [teacher.id] });
  }
  return { ...credentials, id: teacher.id };
}

export function saveGradesFixture(page, classId, title, entries) {
  return api(page, "PUT", `/api/classes/${classId}/grades`, {
    original: null,
    assessment: { title, assessed_at: "2026-01-05", max_score: 10 },
    entries: entries.map(([student, score, note = ""]) => ({ student_id: student.id, grade_id: null, score, note })),
  });
}

// Lớp có đủ dữ liệu ở cả năm thẻ: em đã nghỉ, nhiều buổi đã điểm danh, nhiều bài kiểm tra và học phí.
export async function createFullClassFixture(page) {
  const classroom = await api(page, "POST", "/api/classes", {
    name: "Lớp đủ dữ liệu E2E",
    description: "Ôn tập chuẩn bị thi chuyển cấp, học tại cơ sở hai.",
    monthly_fee_vnd: 1_250_000,
  });
  const students = [];
  const enrollments = [];
  for (const name of ["Nguyễn Hoàng Khánh Phương Linh", "Trần Mẫu Bình", "Lê Mẫu Châu"]) {
    students.push(await createStudentFixture(page, name));
    enrollments.push(await enrollFixture(page, classroom.id, students.at(-1).id));
  }
  const today = enrollments[0].joined_on;
  for (const hour of ["07", "08", "09", "10", "13", "14", "15", "16"]) {
    const session = await api(page, "POST", "/api/schedules", {
      class_id: classroom.id,
      starts_at: `${today}T${hour}:00:00`,
      ends_at: `${today}T${hour}:45:00`,
      location: "Phòng A202, cơ sở hai",
    });
    await api(page, "PUT", `/api/attendance/session/${session.id}`, {
      records: enrollments.map(({ id }, index) => ({ enrollment_id: id, status: ["PRESENT", "ABSENT", "EXCUSED"][index] })),
    });
  }
  // Hai buổi ở năm khác để thẻ Lịch học có đủ nhóm "Sắp tới" và "Đã qua" với ngày đầy đủ.
  for (const day of ["2020-01-04", "2040-01-07"]) {
    await api(page, "POST", "/api/schedules", {
      class_id: classroom.id, starts_at: `${day}T17:30:00`, ends_at: `${day}T19:00:00`, location: "Phòng A202, cơ sở hai",
    });
  }
  const note = "Làm bài cẩn thận nhưng còn sai dấu ở hai câu cuối, cần luyện thêm.";
  for (const title of ["Kiểm tra 15 phút", "Kiểm tra giữa kỳ phần đại số và hình học", "Bài tập về nhà", "Thi thử vào lớp 10", "Kiểm tra cuối kỳ"]) {
    await saveGradesFixture(page, classroom.id, title, [[students[0], 8.25, note], [students[1], 7], [students[2], 9.5]]);
  }
  await api(page, "POST", "/api/payments/generate", { class_id: classroom.id, billing_month: today.slice(0, 7) });
  await api(page, "POST", `/api/enrollments/${enrollments[2].id}/leave`, { left_on: today });
  return { classroom, students };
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
