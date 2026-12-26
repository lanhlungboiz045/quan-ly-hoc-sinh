import { expect, test } from "@playwright/test";
import {
  api,
  createClassFixture,
  createE2eEnvironment,
  createScheduleFixture,
  createStudentFixture,
  enrollFixture,
  login,
} from "./helpers.js";

let environment;
let baseURL;

test.beforeEach(async () => {
  environment = await createE2eEnvironment();
  baseURL = environment.baseURL;
});

test.afterEach(async () => {
  await environment?.cleanup();
});

test("admin login persists across reload", async ({ page }) => {
  await login(page, baseURL);
  await expect(page.getByRole("button", { name: "Học sinh" })).toBeVisible();
  await expect(page.getByText("Quản trị viên E2E", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
});

test("student and class creation supports enrollment and roster review", async ({ page }) => {
  await login(page, baseURL);
  const studentName = "Học sinh E2E Linh";
  const className = "Lớp E2E Toán";

  await page.getByRole("button", { name: "Học sinh" }).click();
  await page.locator(".student-toolbar").getByRole("button", { name: "Thêm học sinh", exact: true }).click();
  await page.getByLabel("Họ và tên").fill(studentName);
  await page.getByLabel("Khối").selectOption("8");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByText(studentName)).toBeVisible();

  await page.getByRole("button", { name: "Lớp học" }).click();
  await page.locator(".page-heading .page-actions").getByRole("button", { name: "Thêm lớp" }).click();
  await page.getByLabel("Tên lớp").fill(className);
  await page.getByLabel("Khối").selectOption("8");
  await page.getByLabel("Học phí tháng (VND)").fill("750000");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();

  const classRow = page.getByRole("row", { name: new RegExp(className) });
  await expect(classRow).toBeVisible();
  await classRow.getByRole("button", { name: `Xem chi tiết lớp ${className}` }).click();
  await page.getByRole("button", { name: "Xếp học sinh", exact: true }).click();
  const enrollmentDialog = page.getByRole("dialog", { name: `Xếp vào ${className}` });
  await enrollmentDialog.getByRole("checkbox", { name: studentName }).check();
  await enrollmentDialog.getByRole("button", { name: "Xếp 1 học sinh" }).click();

  const roster = page.getByRole("table", { name: `Danh sách học sinh lớp ${className}` });
  await expect(roster).toContainText(studentName);
});

test("class roster edits like a spreadsheet, keeps withdrawn students and exports Excel", async ({ page }) => {
  await login(page, baseURL);
  const classroom = await createClassFixture(page, "Văn sổ lớp E2E", 125_000);
  const student = await createStudentFixture(page, "Phan Mẫu Bảo");
  await enrollFixture(page, classroom.id, student.id);
  await page.goto(`${baseURL}/#/classes/${classroom.id}`);
  const roster = page.getByRole("table", { name: `Danh sách học sinh lớp ${classroom.name}` });
  const cell = (label) => roster.getByRole("button", { name: new RegExp(`^Sửa ${label} của ${student.full_name}`) });

  await expect(roster.getByRole("cell", { name: student.full_name })).toBeVisible();
  await expect(cell("Lớp")).toHaveCount(0);
  await page.getByRole("button", { name: "Sửa danh sách" }).click();

  // Hai ô liên tiếp của cùng một học sinh phải cùng được giữ.
  await cell("Lớp").focus();
  await page.keyboard.type("9A2");
  await page.keyboard.press("Tab");
  await page.keyboard.type("THCS Mẫu");
  await page.keyboard.press("Enter");
  await roster.getByRole("combobox", { name: `Tô màu dòng của ${student.full_name}` }).selectOption("GREEN");
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  await page.getByRole("textbox", { name: "Họ và tên học sinh mới" }).fill("Đỗ Mẫu Anh");
  await page.keyboard.press("Enter");
  await expect(roster.getByRole("row", { name: /Đỗ Mẫu Anh/ })).toBeVisible();

  await page.getByRole("button", { name: "Rút học sinh" }).click();
  const leaveDialog = page.getByRole("dialog");
  await leaveDialog.getByRole("combobox").selectOption({ label: "Đỗ Mẫu Anh" });
  await leaveDialog.locator(".modal-actions button").last().click();
  await expect(roster.getByRole("row", { name: /Đỗ Mẫu Anh/ })).toContainText("Nghỉ từ");

  await page.reload();
  const savedRow = roster.getByRole("row", { name: /Phan Mẫu Bảo/ });
  await expect(savedRow.getByRole("cell", { name: "9A2", exact: true })).toBeVisible();
  await expect(savedRow.getByRole("cell", { name: "THCS Mẫu", exact: true })).toBeVisible();
  await expect(roster.getByRole("row", { name: /Phan Mẫu Bảo/ })).toHaveClass("is-green");
  await expect(roster.getByRole("row", { name: /Đỗ Mẫu Anh/ })).toHaveClass("is-yellow");

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất Excel" }).click();
  expect((await downloading).suggestedFilename()).toMatch(/^Văn sổ lớp E2E-.*\.xlsx$/);
});

test("attendance edits save and persist after reload", async ({ page }) => {
  await login(page, baseURL);
  const student = await createStudentFixture(page, "Học sinh điểm danh E2E");
  const classroom = await createClassFixture(page, "Lớp điểm danh E2E");
  await enrollFixture(page, classroom.id, student.id);
  const schedule = await createScheduleFixture(page, classroom.id);

  await page.goto(`${baseURL}/#/attendance?session=${schedule.id}`);
  const presentButton = page.getByRole("group", { name: `Chuyên cần của ${student.full_name}` }).getByRole("button", { name: "Có mặt" });
  await expect(presentButton).toBeVisible();
  await page.getByRole("button", { name: "Tất cả có mặt" }).click();
  await page.getByRole("button", { name: "Lưu buổi học" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu" })).toBeVisible();
  await expect(presentButton).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(page.getByRole("group", { name: `Chuyên cần của ${student.full_name}` }).getByRole("button", { name: "Có mặt" })).toHaveAttribute("aria-pressed", "true");
});

test("an unsaved attendance sheet asks before leaving through Hôm nay", async ({ page }) => {
  await login(page, baseURL);
  const student = await createStudentFixture(page, "Học sinh chưa lưu E2E");
  const classroom = await createClassFixture(page, "Lớp chưa lưu E2E");
  await enrollFixture(page, classroom.id, student.id);
  await createScheduleFixture(page, classroom.id);
  const sheet = page.getByRole("group", { name: `Chuyên cần của ${student.full_name}` });
  const presentButton = sheet.getByRole("button", { name: "Có mặt" });
  const dialog = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });

  await page.getByRole("button", { name: "Lịch học", exact: true }).click();
  await page.getByRole("link", { name: new RegExp(`^Điểm danh ${classroom.name} lúc 19:00 ngày `) }).click();
  await presentButton.click();

  await page.goBack();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/#\/attendance\?session=/);

  await page.getByRole("button", { name: "Hôm nay", exact: true }).click();
  await dialog.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(presentButton).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Hôm nay", exact: true }).click();
  await dialog.getByRole("button", { name: "Bỏ thay đổi" }).click();
  await expect(page).toHaveURL(/#\/today$/);
  await expect(page.getByRole("link", { name: `Điểm danh ${classroom.name} lúc 19:00` })).toBeVisible();
});

test("weekly pattern creates many sessions at once and skips them the second time", async ({ page }) => {
  await login(page, baseURL);
  await api(page, "POST", "/api/classes", { name: "Toán lịch tuần", grade_level: 9, description: "", monthly_fee_vnd: 0 });
  await page.getByRole("button", { name: "Lịch học" }).click();
  await page.getByRole("button", { name: "Tạo lịch theo tuần" }).click();
  const dialog = page.getByRole("dialog", { name: "Tạo lịch theo tuần" });
  const fill = async () => {
    await dialog.getByRole("combobox").selectOption({ label: "Toán lịch tuần" });
    await dialog.getByRole("button", { name: "Thứ Hai" }).click();
    await dialog.getByRole("button", { name: "Thứ Năm" }).click();
    await dialog.getByLabel("Giờ bắt đầu").fill("17:30");
    await dialog.getByLabel("Giờ kết thúc").fill("19:00");
    await dialog.getByLabel("Từ ngày").fill("2027-01-04");
    await dialog.getByLabel("Đến ngày").fill("2027-01-31");
  };
  await fill();
  await dialog.getByRole("checkbox", { name: /Thứ Năm, 07\/01\/2027/ }).uncheck();
  await dialog.getByRole("button", { name: "Tạo 7 buổi học" }).click();
  await expect(page.locator(".notice, [role=status]").filter({ hasText: "Đã tạo 7 buổi học." }).first()).toBeVisible();
  await expect(page.getByText("7 buổi học", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Tạo lịch theo tuần" }).click();
  await fill();
  await expect(dialog.getByRole("button", { name: "Tạo 1 buổi học" })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: /trùng buổi đã có/ })).toHaveCount(7);
});

test("payments generate invoices, collect partial amounts and print-ready receipt data", async ({ page }) => {
  await login(page, baseURL);
  const student = await createStudentFixture(page, "Học sinh học phí E2E");
  const classroom = await createClassFixture(page, "Lớp học phí E2E", 500_000);
  await enrollFixture(page, classroom.id, student.id);
  const month = new Date().toISOString().slice(0, 7);

  await page.goto(`${baseURL}/#/payments?month=${month}`);
  await page.getByRole("button", { name: "Tạo hóa đơn", exact: true }).click();
  await page.getByRole("dialog", { name: "Tạo hoá đơn tháng" }).getByRole("button", { name: "Tạo hoá đơn" }).click();

  const row = page.getByRole("row", { name: new RegExp(student.full_name) });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Thu tiền" }).click();
  const collectDialog = page.getByRole("dialog", { name: `Thu tiền · ${student.full_name}` });
  await collectDialog.getByLabel("Số tiền thu lần này (VND)").fill("200000");
  await collectDialog.getByRole("button", { name: /Thu 200\.000/ }).click();

  await expect(row).toContainText("200.000");
  await expect(row).toContainText("Thu một phần");
  await row.getByRole("button", { name: "Biên lai" }).click();
  const receipt = page.getByRole("dialog", { name: "Phiếu thu học phí" });
  await expect(receipt).toContainText(student.full_name);
  await expect(receipt).toContainText("200.000 ₫");
  await expect(receipt).toContainText("300.000 ₫");
});

test("teacher is restricted to assigned-class screens", async ({ page }) => {
  await login(page, baseURL);
  const teacherCredentials = {
    username: "e2e-teacher",
    password: "teacher-local-password-2026",
  };
  const teacher = await api(page, "POST", "/api/users", {
    username: teacherCredentials.username,
    display_name: "Giáo viên E2E",
    password: teacherCredentials.password,
  });
  const classroom = await createClassFixture(page, "Lớp giáo viên E2E");
  const student = await createStudentFixture(page, "Học sinh giáo viên E2E");
  await enrollFixture(page, classroom.id, student.id);
  await api(page, "PUT", `/api/classes/${classroom.id}/teachers`, { teacher_ids: [teacher.id] });

  await page.context().clearCookies();
  await login(page, baseURL, teacherCredentials);
  await expect(page.getByRole("button", { name: "Học sinh" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Học phí" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Điểm" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chuyên cần" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nhập Excel" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tải mẫu Excel" })).toHaveCount(0);

  await page.goto(`${baseURL}/#/payments`);
  await expect(page).toHaveURL(/#\/today$/);
  await expect(page.getByRole("heading", { name: "Hôm nay", exact: true })).toBeVisible();
});

test("teacher marks an absence and the admin reports it to parents", async ({ page }) => {
  await login(page, baseURL);
  const teacherCredentials = { username: "e2e-teacher-vang", password: "teacher-local-password-2026" };
  const teacher = await api(page, "POST", "/api/users", {
    username: teacherCredentials.username,
    display_name: "Giáo viên báo vắng E2E",
    password: teacherCredentials.password,
  });
  const classroom = await createClassFixture(page, "Lớp báo vắng E2E");
  const student = await api(page, "POST", "/api/students", {
    full_name: "Học sinh vắng E2E",
    contact_phone: "0912345678",
  });
  await enrollFixture(page, classroom.id, student.id);
  await api(page, "PUT", `/api/classes/${classroom.id}/teachers`, { teacher_ids: [teacher.id] });
  await createScheduleFixture(page, classroom.id);
  const absenceHeading = page.getByRole("heading", { name: "Vắng cần báo phụ huynh" });
  const sessions = page.getByRole("list", { name: "Buổi học", exact: true });

  await page.context().clearCookies();
  await login(page, baseURL, teacherCredentials);
  await page.getByRole("link", { name: `Điểm danh ${classroom.name} lúc 19:00` }).click();
  await page.getByRole("group", { name: `Chuyên cần của ${student.full_name}` }).getByRole("button", { name: "Vắng" }).click();
  await page.getByRole("button", { name: "Lưu buổi học" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu" })).toBeVisible();
  await page.getByRole("button", { name: "Hôm nay", exact: true }).click();
  await expect(sessions.getByText("Đã điểm danh", { exact: true })).toBeVisible();
  await expect(absenceHeading).toHaveCount(0);

  await page.context().clearCookies();
  await login(page, baseURL);
  const absences = page.getByRole("list", { name: "Vắng cần báo phụ huynh" });
  const report = page.getByRole("button", { name: `Đã báo phụ huynh của ${student.full_name}` });
  await expect(absences).toContainText(student.full_name);
  await expect(absences).toContainText("0912345678");
  await report.click();
  await expect(report).toHaveCount(0);

  await page.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(absences).toContainText(student.full_name);

  // Chờ máy chủ ghi xong rồi mới tải lại, nếu không trang có thể được tải trước khi lưu.
  const saved = page.waitForResponse((response) => response.url().endsWith("/notified") && response.request().method() === "POST");
  await report.click();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(page.getByText("Không có em nào cần báo.")).toBeVisible();
  await expect(report).toHaveCount(0);
});

test("keyboard closes collection dialog and restores focus", async ({ page }) => {
  await login(page, baseURL);
  const student = await createStudentFixture(page, "Học sinh bàn phím E2E");
  const classroom = await createClassFixture(page, "Lớp bàn phím E2E", 100_000);
  await enrollFixture(page, classroom.id, student.id);
  const month = new Date().toISOString().slice(0, 7);

  await page.goto(`${baseURL}/#/payments?month=${month}`);
  await page.getByRole("button", { name: "Tạo hóa đơn", exact: true }).click();
  await page.getByRole("dialog", { name: "Tạo hoá đơn tháng" }).getByRole("button", { name: "Tạo hoá đơn" }).click();
  const row = page.getByRole("row", { name: new RegExp(student.full_name) });
  const collectButton = row.getByRole("button", { name: "Thu tiền" });
  await collectButton.focus();
  await page.keyboard.press("Enter");

  const collectDialog = page.getByRole("dialog", { name: `Thu tiền · ${student.full_name}` });
  await expect(collectDialog.getByLabel("Số tiền thu lần này (VND)")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(collectDialog).toHaveCount(0);
  await expect(collectButton).toBeFocused();
});

test("today, schedule, student, attendance and payment screens do not overflow at mobile and tablet widths", async ({ page }) => {
  await login(page, baseURL);
  const student = await createStudentFixture(page, "Học sinh responsive E2E");
  const classroom = await createClassFixture(page, "Lớp responsive E2E", 250_000);
  const enrollment = await enrollFixture(page, classroom.id, student.id);
  const schedule = await createScheduleFixture(page, classroom.id);
  // Một em vắng để trang Hôm nay có đủ buổi học, danh sách vắng và học phí.
  await api(page, "PUT", `/api/attendance/session/${schedule.id}`, {
    records: [{ enrollment_id: enrollment.id, status: "ABSENT" }],
  });
  const month = new Date().toISOString().slice(0, 7);
  for (const width of [375, 390, 768]) {
    await page.setViewportSize({ width, height: 812 });
    for (const route of [
      "/#/today",
      "/#/schedules",
      "/#/students",
      `/#/attendance?session=${schedule.id}`,
      `/#/payments?month=${month}`,
    ]) {
      await page.goto(`${baseURL}${route}`);
      await expect(page.locator(".topbar h1")).toBeVisible();
      if (route === "/#/today") {
        await expect(page.getByRole("list", { name: "Vắng cần báo phụ huynh" })).toBeVisible();
        const tuitionLink = await page.getByRole("link", { name: /chưa tạo học phí/ }).boundingBox();
        expect(tuitionLink.height, `tuition link height at ${width}px`).toBeGreaterThanOrEqual(24);
      }
      if (route === "/#/schedules") await expect(page.getByRole("link", { name: new RegExp(`^Điểm danh ${classroom.name}`) })).toBeVisible();
      const hasOverflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth > globalThis.window.innerWidth);
      expect(hasOverflow, `horizontal overflow at ${width}px on ${route}`).toBe(false);
    }
  }
});

test("light and dark color schemes use their matching surfaces", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await login(page, baseURL);

  const themeToggle = page.getByRole("button", { name: /Chuyển sang giao diện/ });
  await themeToggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  let darkPaper = await page.evaluate(() => globalThis.getComputedStyle(globalThis.document.documentElement).getPropertyValue("--paper").trim());
  expect(darkPaper.toLowerCase()).toBe("#1c2533");
  // Màn điểm danh chỉ mở được kèm một buổi học.
  const classroom = await createClassFixture(page, "Lớp giao diện E2E");
  const schedule = await createScheduleFixture(page, classroom.id);
  for (const route of ["/today", "/overview", "/students", "/classes", "/schedules", `/attendance?session=${schedule.id}`, "/grades", "/payments", "/users"]) {
    await page.goto(`${baseURL}/#${route}`);
    await expect(page.locator(".topbar h1")).toBeVisible();
    const headingColor = await page.locator(".topbar h1").evaluate((element) => globalThis.getComputedStyle(element).color);
    expect(headingColor, `heading color on ${route}`).toBe("rgb(241, 245, 251)");
  }
  await page.goto(`${baseURL}/#/users`);
  await page.locator(".empty-state strong").waitFor();
  const darkText = await page.evaluate(() => ({
    emptyState: globalThis.getComputedStyle(globalThis.document.querySelector(".empty-state strong")).color,
    brand: globalThis.getComputedStyle(globalThis.document.querySelector(".brand strong")).color,
    heading: globalThis.getComputedStyle(globalThis.document.querySelector(".topbar h1")).color,
  }));
  expect(darkText).toEqual({
    emptyState: "rgb(241, 245, 251)",
    brand: "rgb(31, 85, 165)",
    heading: "rgb(241, 245, 251)",
  });
  await page.goto(`${baseURL}/#/payments`);
  await page.locator(".payments-page .money-card span").first().waitFor();
  const darkPaymentText = await page.evaluate(() => ({
    metricLabel: globalThis.getComputedStyle(globalThis.document.querySelector(".payments-page .money-card span")).color,
    filterLabel: globalThis.getComputedStyle(globalThis.document.querySelector(".payment-toolbar label")).color,
  }));
  expect(darkPaymentText).toEqual({
    metricLabel: "rgb(192, 204, 221)",
    filterLabel: "rgb(192, 204, 221)",
  });

  await page.goto(`${baseURL}/#/overview`);
  const darkOverviewNav = await page.locator(".nav-link.active").evaluate((element) => globalThis.getComputedStyle(element).color);
  expect(darkOverviewNav).toBe("rgb(165, 202, 255)");
  await page.getByRole("button", { name: "Chuyển sang giao diện sáng" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const lightPaper = await page.evaluate(() => globalThis.getComputedStyle(globalThis.document.documentElement).getPropertyValue("--paper").trim());
  expect(lightPaper.toLowerCase()).toBe("#f4f7fb");
  await page.goto(`${baseURL}/#/users`);
  await page.locator(".empty-state strong").waitFor();
  await expect.poll(() => page.locator(".empty-state strong").evaluate((element) => globalThis.getComputedStyle(element).color))
    .toBe("rgb(23, 35, 58)");
});

test("production serves compressed JavaScript assets", async ({ page }) => {
  await page.goto(baseURL);
  await page.getByRole("heading", { name: "Đăng nhập" }).waitFor();
  const asset = await page.evaluate(() => {
    const entry = globalThis.performance.getEntriesByType("resource").find((item) => item.name.includes("/assets/index-") && item.name.endsWith(".js"));
    return entry ? { encoded: entry.encodedBodySize, decoded: entry.decodedBodySize } : null;
  });

  expect(asset).not.toBeNull();
  expect(asset.encoded).toBeLessThan(asset.decoded);
});

test("overview, roster and receipt print views isolate their content", async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.window.print = () => {};
  });
  await login(page, baseURL);

  await page.goto(`${baseURL}/#/overview`);
  await page.getByRole("button", { name: "In báo cáo", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-print-target", "overview");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".sidebar")).toHaveCSS("display", "none");
  await expect(page.locator(".content-sheet")).toHaveCSS("display", "block");
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => globalThis.window.dispatchEvent(new globalThis.Event("afterprint")));

  const student = await createStudentFixture(page, "Học sinh in lớp E2E");
  const classroom = await createClassFixture(page, "Lớp in danh sách E2E", 125_000);
  await enrollFixture(page, classroom.id, student.id);
  await page.goto(`${baseURL}/#/classes`);
  const classRow = page.getByRole("row", { name: new RegExp(classroom.name) });
  await classRow.getByRole("button", { name: new RegExp(`Xem chi tiết lớp ${classroom.name}`) }).click();
  const roster = page.getByRole("table", { name: `Danh sách học sinh lớp ${classroom.name}` });
  await expect(roster).toBeVisible();
  await page.getByRole("button", { name: "In danh sách lớp" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-print-target", "class-roster");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".sidebar")).toHaveCSS("display", "none");
  await expect(page.locator(".class-detail-content .print-action")).toHaveCSS("display", "none");
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => globalThis.window.dispatchEvent(new globalThis.Event("afterprint")));

  const month = new Date().toISOString().slice(0, 7);
  await page.goto(`${baseURL}/#/payments?month=${month}`);
  await page.getByRole("button", { name: "Tạo hóa đơn", exact: true }).click();
  await page.getByRole("dialog", { name: "Tạo hoá đơn tháng" }).getByRole("button", { name: "Tạo hoá đơn" }).click();
  const paymentRow = page.getByRole("row", { name: new RegExp(student.full_name) });
  await paymentRow.getByRole("button", { name: "Biên lai" }).click();
  const receiptDialog = page.getByRole("dialog", { name: "Phiếu thu học phí" });
  await expect(receiptDialog).toBeVisible();
  await page.getByRole("button", { name: "In phiếu" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-print-target", "receipt");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".app-frame")).toHaveCSS("display", "none");
  await expect(page.locator(".receipt-overlay")).toHaveCSS("display", "block");
  await expect(page.locator(".receipt-actions")).toHaveCSS("display", "none");
});
