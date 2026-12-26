import { expect, test } from "@playwright/test";
import {
  adminCredentials,
  api,
  createClassFixture,
  createE2eEnvironment,
  createFullClassFixture,
  createScheduleFixture,
  createStudentFixture,
  createTeacherFixture,
  enrollFixture,
  login,
  saveGradesFixture,
} from "./helpers.js";
import { localToday } from "../shared/validation.js";

let environment;
let baseURL;

// Các thao tác của lớp nằm trong menu "Thêm" ở đầu trang lớp.
async function chooseClassAction(page, name) {
  await page.getByRole("button", { name: "Thêm thao tác lớp học" }).click();
  await page.getByRole("group", { name: "Thao tác lớp học" }).getByRole("button", { name, exact: true }).click();
}

// Tên nút của một buổi trong lịch tuần bắt đầu bằng giờ học rồi tới tên lớp.
function weekSession(page, time, classroom) {
  return page.getByRole("button", { name: new RegExp(`^${time} ${classroom.name}`) });
}

async function expectNoOverflow(page, place) {
  const { width, hasOverflow } = await page.evaluate(() => ({
    width: globalThis.window.innerWidth,
    hasOverflow: globalThis.document.documentElement.scrollWidth > globalThis.window.innerWidth,
  }));
  expect(hasOverflow, `horizontal overflow at ${width}px on ${place}`).toBe(false);
}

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
  await chooseClassAction(page, "Xếp học sinh");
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

  await chooseClassAction(page, "Rút học sinh");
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
  await weekSession(page, "19:00 – 20:00", classroom).click();
  await page.getByRole("dialog", { name: classroom.name }).getByRole("link", { name: "Điểm danh", exact: true }).click();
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
  await page.getByLabel("Xem tuần có ngày").fill("2027-01-04");
  const sessions = weekSession(page, "17:30 – 19:00", { name: "Toán lịch tuần" });
  const weeks = [
    ["04/01 – 10/01", ["Thứ Hai 04/01"]],
    ["11/01 – 17/01", ["Thứ Hai 11/01", "Thứ Năm 14/01"]],
    ["18/01 – 24/01", ["Thứ Hai 18/01", "Thứ Năm 21/01"]],
    ["25/01 – 31/01", ["Thứ Hai 25/01", "Thứ Năm 28/01"]],
  ];
  for (const [range, days] of weeks) {
    await expect(page.getByRole("heading", { name: range, exact: true })).toBeVisible();
    for (const day of days) {
      await expect(page.getByRole("region", { name: day }).getByRole("button")).toHaveCount(1);
    }
    await expect(sessions).toHaveCount(days.length);
    await page.getByRole("button", { name: "Tuần sau" }).click();
  }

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
  const month = localToday().slice(0, 7);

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

// Năm thẻ của trang lớp: đoạn đường dẫn và bảng hoặc danh sách phải hiện xong trước khi đo.
const classTabContents = [
  ["", (page) => page.getByRole("table", { name: /^Danh sách học sinh lớp/ })],
  ["/attendance", (page) => page.getByRole("table", { name: /^Chuyên cần tháng/ })],
  ["/grades", (page) => page.getByRole("table", { name: "Điểm của lớp" })],
  ["/payments", (page) => page.getByRole("table", { name: /^Học phí tháng/ })],
  ["/schedule", (page) => page.getByRole("list", { name: "Đã qua" })],
];

test("teacher enters scores for the whole class and one wrong cell saves nothing", async ({ page }) => {
  await login(page, baseURL);
  const classroom = await createClassFixture(page, "Lớp nhập điểm E2E", 500_000);
  const otherClass = await createClassFixture(page, "Lớp người khác E2E", 500_000);
  const first = await createStudentFixture(page, "An Mẫu E2E");
  const second = await createStudentFixture(page, "Bình Mẫu E2E");
  for (const student of [first, second]) await enrollFixture(page, classroom.id, student.id);
  await createScheduleFixture(page, classroom.id);
  const month = localToday().slice(0, 7);
  await api(page, "POST", "/api/payments/generate", { class_id: classroom.id, billing_month: month });
  const teacher = await createTeacherFixture(page, "e2e-teacher-diem", "Giáo viên nhập điểm E2E", [classroom.id]);

  // Đọc mọi phản hồi trước khi trình duyệt nhận, kể cả phản hồi đăng nhập.
  const received = [];
  await page.route("**/api/**", async (route) => {
    const response = await route.fetch();
    received.push([new globalThis.URL(route.request().url()).pathname, await response.text()]);
    await route.fulfill({ response });
  });
  await page.context().clearCookies();
  await login(page, baseURL, teacher);
  await expect(page.getByRole("list", { name: "Buổi học", exact: true })).toContainText(classroom.name);
  await page.getByRole("button", { name: "Lớp học", exact: true }).click();
  await expect(page.getByText(otherClass.name)).toHaveCount(0);
  await page.getByRole("button", { name: `Xem chi tiết lớp ${classroom.name}` }).click();
  const tabs = page.getByRole("navigation", { name: "Các thẻ của lớp" });
  await expect(tabs.getByRole("link")).toHaveText(["Học sinh", "Chuyên cần", "Điểm", "Lịch học"]);
  await expect(page.getByRole("table", { name: `Danh sách học sinh lớp ${classroom.name}` })).toBeVisible();
  await tabs.getByRole("link", { name: "Chuyên cần" }).click();
  await expect(page.getByRole("table", { name: /^Chuyên cần tháng/ })).toBeVisible();
  await tabs.getByRole("link", { name: "Lịch học" }).click();
  await expect(page.getByRole("list", { name: "Hôm nay" })).toBeVisible();

  await tabs.getByRole("link", { name: "Điểm" }).click();
  await page.getByRole("button", { name: "Thêm bài" }).click();
  const editor = page.getByRole("region", { name: "Thêm bài" });
  const secondScore = editor.getByLabel(`Điểm của ${second.full_name}`);
  await editor.getByLabel("Tên bài").fill("Kiểm tra 15 phút");
  await editor.getByLabel(`Điểm của ${first.full_name}`).fill("8,5");
  await secondScore.fill("11");
  await editor.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(editor.getByRole("alert")).toHaveText("Có 1 ô chưa đúng. Chưa lưu ô nào.");
  await expect(secondScore).toHaveAttribute("aria-invalid", "true");
  await expect(secondScore).toHaveAccessibleDescription("Điểm vượt quá điểm tối đa 10.");
  await expect(secondScore).toBeFocused();
  await expect(editor.getByLabel(`Điểm của ${first.full_name}`)).not.toHaveAttribute("aria-invalid");
  expect((await api(page, "GET", `/api/classes/${classroom.id}/grades`)).assessments).toEqual([]);

  await secondScore.fill("9");
  await editor.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await page.reload();
  const grades = page.getByRole("table", { name: "Điểm của lớp" });
  await expect(grades.getByRole("row", { name: new RegExp(first.full_name) }).getByRole("cell")).toHaveText(["8,5"]);
  await expect(grades.getByRole("row", { name: new RegExp(second.full_name) }).getByRole("cell")).toHaveText(["9"]);

  await page.goto(`${baseURL}/#/classes/${otherClass.id}`);
  await expect(page.getByText("Bạn không được phân công lớp này.")).toBeVisible();

  const paths = received.map(([path]) => path);
  expect(paths).toEqual(expect.arrayContaining([
    "/api/auth/login", "/api/auth/me", "/api/today", "/api/classes", `/api/classes/${classroom.id}`, `/api/classes/${classroom.id}/roster`,
    `/api/classes/${classroom.id}/attendance`, `/api/classes/${classroom.id}/sessions`, `/api/classes/${classroom.id}/grades`, `/api/classes/${otherClass.id}`,
  ]));
  expect(received.filter(([, body]) => body.includes("_vnd") || body.includes("students_owing"))).toEqual([]);
});

test("a score edited after another teacher changed it reports the conflict and keeps the draft", async ({ page, playwright }) => {
  await login(page, baseURL);
  const classroom = await createClassFixture(page, "Lớp trùng điểm E2E");
  const student = await createStudentFixture(page, "Chi Mẫu E2E");
  await enrollFixture(page, classroom.id, student.id);
  await saveGradesFixture(page, classroom.id, "Bài chung", [[student, 6]]);
  const teacher = await createTeacherFixture(page, "e2e-teacher-mot", "Giáo viên một E2E");
  const colleague = await createTeacherFixture(page, "e2e-teacher-hai", "Giáo viên hai E2E");
  await api(page, "PUT", `/api/classes/${classroom.id}/teachers`, { teacher_ids: [teacher.id, colleague.id] });

  await page.context().clearCookies();
  await login(page, baseURL, teacher);
  await page.goto(`${baseURL}/#/classes/${classroom.id}/grades`);
  await page.getByRole("button", { name: /^Sửa bài Bài chung/ }).click();
  const editor = page.getByRole("region", { name: "Sửa bài Bài chung" });
  const score = editor.getByLabel(`Điểm của ${student.full_name}`);
  const note = editor.getByLabel(`Ghi chú của ${student.full_name}`);
  await score.fill("7,5");
  await note.fill("Nháp của giáo viên một");

  // Chuyển thẻ khi còn chữ chưa lưu thì hỏi; Hủy giữ nguyên nháp.
  const question = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  const attendanceTab = page.getByRole("navigation", { name: "Các thẻ của lớp" }).getByRole("link", { name: "Chuyên cần" });
  await attendanceTab.click();
  await question.getByRole("button", { name: "Hủy" }).click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`#/classes/${classroom.id}/grades$`));
  await expect(score).toHaveValue("7,5");

  // Đồng nghiệp sửa cùng ô từ máy khác.
  const other = await playwright.request.newContext({ baseURL });
  try {
    expect((await other.post("/api/auth/login", { data: { username: colleague.username, password: colleague.password } })).ok()).toBe(true);
    const { assessments: [{ title, assessed_at, max_score }], students: [{ cells: [cell] }] } = await (await other.get(`/api/classes/${classroom.id}/grades`)).json();
    const identity = { title, assessed_at, max_score };
    const saved = await other.put(`/api/classes/${classroom.id}/grades`, {
      data: {
        original: identity,
        assessment: identity,
        entries: [{ student_id: student.id, grade_id: cell.grade_id, score: 9, note: "", previous: { score: cell.score, note: cell.note } }],
      },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
  } finally {
    await other.dispose();
  }

  await editor.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(editor.getByRole("alert")).toContainText("Có người vừa sửa điểm bài này.");
  await expect(score).toHaveValue("7,5");
  await expect(note).toHaveValue("Nháp của giáo viên một");

  await editor.getByRole("button", { name: "Tải bản mới" }).click();
  await question.getByRole("button", { name: "Bỏ thay đổi" }).click();
  await expect(score).toHaveValue("9");

  await score.fill("10");
  await attendanceTab.click();
  await question.getByRole("button", { name: "Bỏ thay đổi" }).click();
  await expect(page).toHaveURL(/\/attendance$/);
  await expect(editor).toHaveCount(0);
});

test("an expired login keeps typed scores for the same teacher and drops them for another", async ({ page }) => {
  await login(page, baseURL);
  const classroom = await createClassFixture(page, "Lớp hết phiên E2E");
  const student = await createStudentFixture(page, "Dung Mẫu E2E");
  await enrollFixture(page, classroom.id, student.id);
  await saveGradesFixture(page, classroom.id, "Bài hết phiên", [[student, 6]]);
  const teacher = await createTeacherFixture(page, "e2e-teacher-phien", "Giáo viên hết phiên E2E", [classroom.id]);

  await page.context().clearCookies();
  await login(page, baseURL, teacher);
  await page.goto(`${baseURL}/#/classes/${classroom.id}/grades`);
  await page.getByRole("button", { name: /^Sửa bài Bài hết phiên/ }).click();
  const score = page.getByLabel(`Điểm của ${student.full_name}`);
  const save = page.getByRole("button", { name: "Lưu", exact: true });
  const username = page.getByLabel("Tên đăng nhập", { exact: true });
  const password = page.getByLabel("Mật khẩu", { exact: true });
  const submit = page.getByRole("button", { name: "Đăng nhập", exact: true });
  const question = page.getByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
  await score.fill("7,5");

  await page.context().clearCookies();
  await save.click();
  await expect(page.getByRole("alert")).toContainText("Nội dung đang nhập vẫn còn, chưa được lưu.");
  await expect(username).toBeFocused();
  await expect(score).toBeHidden();
  // Đi hết các ô bằng Tab cũng không lọt vào trang đang ẩn.
  for (let step = 0; step < 12; step += 1) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(globalThis.document.activeElement.closest(".app-frame")))).toBe(false);
  }

  await username.fill(teacher.username);
  await password.fill("sai-mat-khau-2026");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("Tên đăng nhập hoặc mật khẩu không đúng.");
  await expect(page.getByRole("alert")).toContainText("Nội dung đang nhập vẫn còn, chưa được lưu.");
  await password.fill(teacher.password);
  await submit.click();
  await expect(score).toHaveValue("7,5");
  await expect(page).toHaveURL(new RegExp(`#/classes/${classroom.id}/grades$`));
  await expect(save).toBeFocused();
  await save.click();
  await expect(page.getByRole("table", { name: "Điểm của lớp" }).getByRole("cell")).toHaveText(["7,5"]);

  // Người khác đăng nhập trên cùng máy: không còn nháp, không bị hỏi.
  await page.getByRole("button", { name: /^Sửa bài Bài hết phiên/ }).click();
  await score.fill("9");
  await page.context().clearCookies();
  await save.click();
  await username.fill(adminCredentials.username);
  await password.fill(adminCredentials.password);
  await submit.click();
  await expect(page).toHaveURL(/#\/today$/);
  await expect(page.getByText("Quản trị viên E2E", { exact: true })).toBeVisible();
  await expect(question).toHaveCount(0);

  await page.goto(`${baseURL}/#/classes/${classroom.id}/grades`);
  await page.getByRole("button", { name: /^Sửa bài Bài hết phiên/ }).click();
  await expect(score).toHaveValue("7,5");
  await score.fill("8");
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await question.getByRole("button", { name: "Hủy" }).click();
  await expect(score).toHaveValue("8");
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await question.getByRole("button", { name: "Bỏ thay đổi" }).click();
  await expect(submit).toBeVisible();
  await expect(question).toHaveCount(0);
});

test("the old scores address opens the class list for both roles and Back leaves it", async ({ page }) => {
  await login(page, baseURL);
  const teacher = await createTeacherFixture(page, "e2e-teacher-duong-dan", "Giáo viên đường dẫn E2E");
  for (const credentials of [undefined, teacher]) {
    await page.context().clearCookies();
    await login(page, baseURL, credentials);
    await page.goto(`${baseURL}/#/schedules`);
    await expect(page.locator(".topbar h1")).toHaveText("Lịch học");
    await page.goto(`${baseURL}/#/grades`);
    await expect(page).toHaveURL(/#\/classes$/);
    await expect(page.locator(".topbar h1")).toHaveText("Lớp học");
    await page.goBack();
    await expect(page).toHaveURL(/#\/schedules$/);
  }
});

test("class tabs and the score editor do not overflow at mobile and tablet widths", async ({ page }) => {
  await login(page, baseURL);
  const { classroom } = await createFullClassFixture(page);
  for (const width of [375, 390, 768]) {
    await page.setViewportSize({ width, height: 812 });
    for (const [segment, content] of classTabContents) {
      await page.goto(`${baseURL}/#/classes/${classroom.id}${segment}`);
      await expect(content(page)).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Các thẻ của lớp" }).locator("[aria-current=page]")).toBeInViewport({ ratio: 0.95 });
      await expectNoOverflow(page, segment || "/students");
    }
    await page.goto(`${baseURL}/#/classes/${classroom.id}/grades`);
    await page.getByRole("button", { name: /^Sửa bài Kiểm tra giữa kỳ/ }).click();
    await expect(page.getByRole("table", { name: "Nhập điểm cả lớp" })).toBeVisible();
    // Ô sai và câu báo lỗi của nó không bị thanh nút ở cuối màn che.
    await page.getByLabel("Điểm của Trần Mẫu Bình").fill("11");
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    const cellError = await page.getByText("Điểm vượt quá điểm tối đa 10.").boundingBox();
    const footer = await page.locator(".assessment-footer").boundingBox();
    expect(cellError.y + cellError.height, `cell error above the footer at ${width}px`).toBeLessThanOrEqual(footer.y);
    await expectNoOverflow(page, "the score editor");
    await page.getByRole("button", { name: "Hủy", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Bỏ thay đổi" }).click();
  }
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

test("teacher cancels a session, the admin reports it, schedules a makeup and the makeup is marked", async ({ page }) => {
  await login(page, baseURL);
  const classroom = await createClassFixture(page, "Lớp báo nghỉ E2E");
  const student = await createStudentFixture(page, "Học sinh học bù E2E");
  await enrollFixture(page, classroom.id, student.id);
  const teacher = await createTeacherFixture(page, "e2e-teacher-nghi", "Giáo viên báo nghỉ E2E", [classroom.id]);
  // Buổi nghỉ và buổi bù cùng ngày nên luôn cùng tuần và cùng tháng, chạy ngày nào cũng vậy.
  const today = localToday();
  const shortDay = `${today.slice(8)}/${today.slice(5, 7)}`;
  await createScheduleFixture(page, classroom.id, { from: "08:00", to: "09:30" });
  const cancelled = weekSession(page, "08:00 – 09:30", classroom);
  const makeup = weekSession(page, "18:00 – 19:30", classroom);
  const dialog = page.getByRole("dialog", { name: classroom.name });

  await page.context().clearCookies();
  await login(page, baseURL, teacher);
  await page.getByRole("button", { name: "Lịch học", exact: true }).click();
  await cancelled.click();
  await dialog.getByRole("button", { name: "Báo nghỉ", exact: true }).click();
  await page.getByRole("dialog", { name: "Báo nghỉ buổi học?" }).getByRole("button", { name: "Báo nghỉ buổi này" }).click();
  await expect(dialog).toContainText(`Nghỉ · ${teacher.display_name} báo`);
  await expect(dialog).toContainText("Chưa báo phụ huynh");
  await expect(dialog.getByRole("link", { name: "Điểm danh", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Đóng" }).click();
  await expect(cancelled).toContainText("Nghỉ · chưa xếp bù");
  await page.getByRole("button", { name: "Hôm nay", exact: true }).click();
  await expect(page.getByRole("list", { name: "Buổi học", exact: true })).toContainText("Nghỉ · chưa xếp bù");
  await expect(page.getByRole("heading", { name: "Buổi nghỉ cần xử lý" })).toHaveCount(0);

  await page.context().clearCookies();
  await login(page, baseURL);
  const pending = page.getByRole("list", { name: "Buổi nghỉ cần xử lý" });
  await expect(pending.getByRole("listitem")).toHaveCount(1);
  await expect(pending).toContainText(classroom.name);
  await expect(pending).toContainText(`${teacher.display_name} báo nghỉ`);
  await pending.getByRole("button", { name: "Đã báo phụ huynh" }).click();
  await expect(pending).toContainText("✓ Đã báo phụ huynh");
  await pending.getByRole("button", { name: "Xếp buổi bù" }).click();
  const form = page.getByRole("dialog", { name: `Xếp buổi bù cho ${shortDay}` });
  await form.getByLabel("Bắt đầu").fill(`${today}T18:00`);
  await expect(form.getByLabel("Kết thúc")).toHaveValue(`${today}T19:30`);
  await form.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(form).toHaveCount(0);
  await expect(pending).toHaveCount(0);

  await page.getByRole("button", { name: "Lịch học", exact: true }).click();
  await expect(cancelled).toContainText(`Nghỉ · bù ${shortDay}`);
  await expect(makeup).toContainText(`Bù cho ${shortDay}`);

  await page.context().clearCookies();
  await login(page, baseURL, teacher);
  await page.getByRole("link", { name: `Điểm danh ${classroom.name} lúc 18:00` }).click();
  await page.getByRole("group", { name: `Chuyên cần của ${student.full_name}` }).getByRole("button", { name: "Có mặt" }).click();
  await page.getByRole("button", { name: "Lưu buổi học" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu" })).toBeVisible();

  await page.goto(`${baseURL}/#/classes/${classroom.id}/attendance`);
  const month = page.getByRole("table", { name: /^Chuyên cần tháng/ });
  await expect(month.getByRole("columnheader")).toHaveText(["Học sinh", shortDay, "Vắng", "Có phép"]);
  await expect(month.getByRole("link", { name: /lúc 18:00$/ })).toBeVisible();
  await expect(month.getByRole("row", { name: new RegExp(student.full_name) }).getByRole("cell")).toHaveText(["Có", "0", "0"]);
});

test("an admin clears attendance marked on the wrong session and cancels it", async ({ page }) => {
  await login(page, baseURL);
  const classroom = await createClassFixture(page, "Lớp điểm danh nhầm E2E");
  const student = await createStudentFixture(page, "Học sinh điểm danh nhầm E2E");
  const enrollment = await enrollFixture(page, classroom.id, student.id);
  const schedule = await createScheduleFixture(page, classroom.id);
  await api(page, "PUT", `/api/attendance/session/${schedule.id}`, {
    records: [{ enrollment_id: enrollment.id, status: "PRESENT" }],
  });
  const session = weekSession(page, "19:00 – 20:00", classroom);
  const dialog = page.getByRole("dialog", { name: classroom.name });
  const cancel = dialog.getByRole("button", { name: "Báo nghỉ", exact: true });

  await page.getByRole("button", { name: "Lịch học", exact: true }).click();
  await expect(session).toContainText("✓ Đã điểm danh");
  await session.click();
  const clear = dialog.getByRole("button", { name: "Xóa điểm danh buổi này" });
  await expect(clear).toBeVisible();
  await expect(cancel).toHaveCount(0);
  await clear.click();
  const question = page.getByRole("dialog", { name: "Xóa điểm danh buổi này?" });
  await expect(question).toContainText("1 lượt điểm danh của buổi này sẽ bị xóa");
  await question.getByRole("button", { name: "Xóa điểm danh", exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(clear).toHaveCount(0);

  await cancel.click();
  const cancelQuestion = page.getByRole("dialog", { name: "Báo nghỉ buổi học?" });
  await cancelQuestion.getByRole("checkbox", { name: /^Không cần dạy bù/ }).check();
  await cancelQuestion.getByRole("button", { name: "Báo nghỉ buổi này" }).click();
  await expect(dialog).toContainText("Không cần bù");
  await dialog.getByRole("button", { name: "Đóng" }).click();
  await expect(session).toContainText("Nghỉ · không cần bù");
  const { schedule: saved, roster } = await api(page, "GET", `/api/attendance/session/${schedule.id}`);
  expect(saved.cancelled).toBe(true);
  expect(roster.map(({ full_name, status }) => [full_name, status || ""])).toEqual([[student.full_name, ""]]);
});

test("the week view works with the keyboard at desktop width and becomes a day list on phones", async ({ page }) => {
  await login(page, baseURL);
  const classroom = await createClassFixture(page, "Lớp Toán nâng cao ôn thi vào lớp 10 chuyên E2E");
  // Tuần cố định: Thứ Hai và Thứ Năm học cùng giờ, Thứ Ba học sớm hơn.
  await createScheduleFixture(page, classroom.id, { day: "2027-01-04" });
  await createScheduleFixture(page, classroom.id, { day: "2027-01-05", from: "08:00", to: "09:30" });
  await createScheduleFixture(page, classroom.id, { day: "2027-01-07" });
  const inDay = (name) => page.getByRole("region", { name }).getByRole("button");
  const monday = inDay("Thứ Hai 04/01");
  const tuesday = inDay("Thứ Ba 05/01");
  const thursday = inDay("Thứ Năm 07/01");
  const dialog = page.getByRole("dialog", { name: classroom.name });
  const closeButton = dialog.getByRole("button", { name: "Đóng" });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseURL}/#/schedules?week=2027-01-04`);
  await expect(thursday).toBeVisible();
  const [mondayBox, tuesdayBox, thursdayBox] = await Promise.all([monday, tuesday, thursday].map((button) => button.boundingBox()));
  expect(mondayBox.y).toBe(thursdayBox.y);
  expect(mondayBox.x).toBeLessThan(tuesdayBox.x);
  expect(tuesdayBox.x).toBeLessThan(thursdayBox.x);
  expect(tuesdayBox.y).toBeLessThan(mondayBox.y);
  await expectNoOverflow(page, "the week grid");

  await page.getByLabel("Giáo viên").focus();
  for (const session of [monday, tuesday, thursday]) {
    await page.keyboard.press("Tab");
    await expect(session).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(dialog).toContainText("Thứ Năm, 07/01/2027");
  await expect(closeButton).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(thursday).toBeFocused();
  await page.getByRole("button", { name: "Tuần trước" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "28/12 – 03/01", exact: true })).toBeVisible();
  await expect(page.getByText("Tuần 28/12 – 03/01 chưa có buổi học.")).toBeVisible();

  for (const width of [375, 390, 768]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(`${baseURL}/#/schedules?week=2027-01-04`);
    await expect(thursday).toBeVisible();
    const days = await page.getByRole("region").filter({ has: page.getByRole("heading", { level: 3 }) }).all();
    expect(days, `days at ${width}px`).toHaveLength(7);
    const boxes = await Promise.all(days.map((day) => day.boundingBox()));
    for (const [index, box] of boxes.slice(1).entries()) {
      expect(box.x, `day ${index + 2} at ${width}px`).toBe(boxes[0].x);
      expect(box.y, `day ${index + 2} at ${width}px`).toBeGreaterThanOrEqual(boxes[index].y + boxes[index].height);
    }
    await expectNoOverflow(page, "the day list");
    await thursday.click();
    await expect(dialog).toBeVisible();
    await expectNoOverflow(page, "the session dialog");
    await closeButton.click();
    await expect(dialog).toHaveCount(0);
  }
});

test("keyboard closes collection dialog and restores focus", async ({ page }) => {
  await login(page, baseURL);
  const student = await createStudentFixture(page, "Học sinh bàn phím E2E");
  const classroom = await createClassFixture(page, "Lớp bàn phím E2E", 100_000);
  await enrollFixture(page, classroom.id, student.id);
  const month = localToday().slice(0, 7);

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
  const month = localToday().slice(0, 7);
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
      if (route === "/#/schedules") await expect(weekSession(page, "19:00 – 20:00", classroom)).toBeVisible();
      await expectNoOverflow(page, route);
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
  const { classroom } = await createFullClassFixture(page);
  // Màn điểm danh chỉ mở được kèm một buổi học.
  const schedule = await createScheduleFixture(page, classroom.id);
  for (const route of ["/today", "/overview", "/students", "/classes", "/schedules", `/attendance?session=${schedule.id}`, "/payments", "/users"]) {
    await page.goto(`${baseURL}/#${route}`);
    await expect(page.locator(".topbar h1")).toBeVisible();
    const headingColor = await page.locator(".topbar h1").evaluate((element) => globalThis.getComputedStyle(element).color);
    expect(headingColor, `heading color on ${route}`).toBe("rgb(241, 245, 251)");
  }
  for (const [segment, content] of classTabContents) {
    await page.goto(`${baseURL}/#/classes/${classroom.id}${segment}`);
    await expect(content(page)).toBeVisible();
    for (const text of [page.locator(".class-detail-title h2"), content(page)]) {
      expect(await text.evaluate((element) => globalThis.getComputedStyle(element).color), `text color on ${segment || "/students"}`).toBe("rgb(241, 245, 251)");
    }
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

  const { classroom, students: [student] } = await createFullClassFixture(page);
  await page.goto(`${baseURL}/#/classes`);
  const classRow = page.getByRole("row", { name: new RegExp(classroom.name) });
  await classRow.getByRole("button", { name: new RegExp(`Xem chi tiết lớp ${classroom.name}`) }).click();
  const roster = page.getByRole("table", { name: `Danh sách học sinh lớp ${classroom.name}` });
  await expect(roster).toBeVisible();
  await page.getByRole("button", { name: "In danh sách lớp" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-print-target", "class-roster");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".sidebar")).toHaveCSS("display", "none");
  await expect(roster.getByRole("row", { name: new RegExp(student.full_name) })).toBeVisible();
  await expect(page.getByRole("heading", { name: classroom.name })).toBeVisible();
  await expect(page.getByText("2 em · Chưa gán giáo viên")).toBeVisible();
  // Mọi chữ khác trên trang đều không được in: thanh thẻ, nút, mô tả, buổi tới, học phí còn nợ.
  const strayText = await page.evaluate(() => {
    const { document, NodeFilter } = globalThis;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found = [];
    // Liên kết "Bỏ qua điều hướng" luôn nằm ngoài mép trái trang giấy.
    const isPrinted = (element) => element.checkVisibility() && element.getBoundingClientRect().right > 0;
    while (walker.nextNode()) {
      const element = walker.currentNode.parentElement;
      const text = walker.currentNode.textContent.trim();
      if (text && isPrinted(element) && !element.closest(".roster-table, .class-detail-title h2, .class-detail-title p.muted")) found.push(text);
    }
    return found;
  });
  expect(strayText).toEqual([]);
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => globalThis.window.dispatchEvent(new globalThis.Event("afterprint")));

  const month = localToday().slice(0, 7);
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
