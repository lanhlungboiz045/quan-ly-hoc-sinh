import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import XLSX from "xlsx";
import {
  createE2eEnvironment,
  createStudentFixture,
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

function writeWorkbook(workbook) {
  const filePath = path.join(os.tmpdir(), `e2e-excel-import-${Date.now()}-${Math.random().toString(36).slice(2)}.xlsx`);
  fs.writeFileSync(filePath, XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
  return filePath;
}

test("admin previews and imports students from an Excel workbook, then skips them on re-import", async ({ page }) => {
  await login(page, baseURL);
  await createStudentFixture(page, "Học sinh đã có E2E");

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["DANH SÁCH HỌC SINH ĐĂNG KÝ"],
      ["STT", "Họ và tên", "Ngày sinh", "Số ĐT liên hệ", "Địa chỉ", "Ghi chú"],
      [],
      [1, "Nguyễn Văn An", 41100, 900000103, "Thôn Mẫu Đông", "Lớp 9A"],
      [2, "Trần Bình", "20/01/2012", "0987 654 321", "Thôn Mẫu Nam", ""],
      [3, "Học sinh đã có E2E", "01/01/2012", "", "", ""],
      [4, "Tổng cộng", "", "", "", ""],
    ]),
    "DS ĐK",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["STT", "Họ và tên", "Ngày sinh", "Số ĐT liên hệ", "Địa chỉ", "Ghi chú"],
      [1, "Nguyễn  Văn  An", "10/07/2012", "0900000103", "Thôn Mẫu Đông", ""],
      [2, "Phan Thị Mẫu Anh", "10/07/2012", "0900000102", "Thôn Mẫu Đoài", ""],
      [3, "Lê Lỗi", "31/02/2012", "", "", ""],
    ]),
    "Lớp phụ",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["STT", "Họ và tên", "Buổi 21", "Buổi 22"],
      [1, "Nguyễn Văn An", "", ""],
    ]),
    "ĐD Toán A1",
  );
  const filePath = writeWorkbook(workbook);

  try {
    await page.getByRole("button", { name: "Học sinh" }).click();
    const fileInput = page.getByLabel("Nhập danh sách học sinh từ Excel");
    await fileInput.setInputFiles(filePath);

    const dialog = page.getByRole("dialog", { name: "Nhập học sinh từ Excel" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("đọc từ 2 sheet: DS ĐK, Lớp phụ.");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Dòng học sinh trong file" }).locator("dd")).toHaveText("6");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Sẽ nhập mới" }).locator("dd")).toHaveText("3");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Trùng trong file" }).locator("dd")).toHaveText("1");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Đã có trong sổ" }).locator("dd")).toHaveText("1");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Dòng lỗi" }).locator("dd")).toHaveText("1");
    await expect(dialog.getByText("Bỏ qua 1 dòng trùng họ tên trong file")).toBeVisible();
    await expect(dialog.getByText("Bỏ qua 1 dòng lỗi")).toBeVisible();
    await expect(dialog.getByText("Bỏ qua 1 sheet không phải danh sách học sinh")).toBeVisible();
    await expect(dialog.getByRole("row", { name: /Nguyễn Văn An/ })).toContainText("2012-07-10");
    await expect(dialog.getByRole("row", { name: /Nguyễn Văn An/ })).toContainText("0900000103");

    await dialog.getByLabel("Khối lớp áp dụng cho học sinh nhập mới").selectOption("8");
    await dialog.getByRole("button", { name: "Nhập 3 học sinh" }).click();

    const notice = page.locator(".notice").filter({ hasText: "Đã nhập" });
    await expect(notice).toContainText("Đã nhập 3/3 học sinh.");
    await expect(notice).toContainText("Bỏ qua 1 học sinh đã có trong sổ.");
    await expect(notice).toContainText("Bỏ qua 1 dòng trùng trong file.");
    await expect(notice).toContainText("Bỏ qua 1 dòng lỗi.");

    const response = await page.request.get(new globalThis.URL("/api/students?q=", baseURL).toString());
    expect(response.ok()).toBe(true);
    const students = await response.json();
    expect(students).toHaveLength(4);
    const names = students.map((student) => student.full_name);
    expect(names).toEqual(expect.arrayContaining(["Học sinh đã có E2E", "Nguyễn Văn An", "Trần Bình", "Phan Thị Mẫu Anh"]));
    expect(names).not.toContain("Lê Lỗi");
    const an = students.find((student) => student.full_name === "Nguyễn Văn An");
    expect({
      date_of_birth: an.date_of_birth,
      contact_phone: an.contact_phone,
      address: an.address,
      notes: an.notes,
      grade_level: an.grade_level,
    }).toEqual({
      date_of_birth: "2012-07-10",
      contact_phone: "0900000103",
      address: "Thôn Mẫu Đông",
      notes: "Lớp 9A",
      grade_level: 8,
    });
    const binh = students.find((student) => student.full_name === "Trần Bình");
    expect(binh.date_of_birth).toBe("2012-01-20");
    expect(binh.contact_phone).toBe("0987654321");
    expect(binh.grade_level).toBe(8);

    await fileInput.setInputFiles(filePath);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Sẽ nhập mới" }).locator("dd")).toHaveText("0");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Đã có trong sổ" }).locator("dd")).toHaveText("4");
    await expect(dialog.getByText(/Không còn học sinh mới để nhập/)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Nhập 0 học sinh" })).toBeDisabled();
    await dialog.getByRole("button", { name: "Hủy" }).click();
    await expect(dialog).toHaveCount(0);
  } finally {
    fs.rmSync(filePath, { force: true });
  }
});

test("admin downloads the Excel template and imports a student filled into it", async ({ page }) => {
  await login(page, baseURL);
  await page.getByRole("button", { name: "Học sinh" }).click();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Tải mẫu Excel" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("mau-nhap-hoc-sinh.xlsx");
  const downloadedPath = await download.path();
  expect(downloadedPath).toBeTruthy();

  const workbook = XLSX.read(fs.readFileSync(downloadedPath), { cellDates: false });
  expect(workbook.SheetNames).toEqual(["Danh sách học sinh", "Hướng dẫn"]);
  const headers = XLSX.utils.sheet_to_json(workbook.Sheets["Danh sách học sinh"], { header: 1, defval: "", raw: true })[0];
  expect(headers).toEqual(["STT", "Họ và tên", "Ngày sinh", "Số ĐT liên hệ", "Địa chỉ", "Ghi chú"]);

  XLSX.utils.sheet_add_aoa(
    workbook.Sheets["Danh sách học sinh"],
    [[1, "Hoàng Thị Mẫu", "05/03/2012", "0912345678", "Sơn Tây", "Nhập theo mẫu"]],
    { origin: "A2" },
  );
  const filledPath = writeWorkbook(workbook);

  try {
    await page.getByLabel("Nhập danh sách học sinh từ Excel").setInputFiles(filledPath);
    const dialog = page.getByRole("dialog", { name: "Nhập học sinh từ Excel" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("đọc từ 1 sheet: Danh sách học sinh.");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Sẽ nhập mới" }).locator("dd")).toHaveText("1");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Dòng lỗi" }).locator("dd")).toHaveText("0");
    await expect(dialog.getByText("Bỏ qua 1 sheet không phải danh sách học sinh")).toBeVisible();
    await expect(dialog.getByRole("row", { name: /Hoàng Thị Mẫu/ })).toContainText("2012-03-05");
    await expect(dialog.getByRole("row", { name: /Hoàng Thị Mẫu/ })).toContainText("0912345678");

    await dialog.getByRole("button", { name: "Nhập 1 học sinh" }).click();
    const notice = page.locator(".notice").filter({ hasText: "Đã nhập" });
    await expect(notice).toContainText("Đã nhập 1/1 học sinh.");

    const response = await page.request.get(new globalThis.URL("/api/students?q=", baseURL).toString());
    expect(response.ok()).toBe(true);
    const students = await response.json();
    expect(students).toHaveLength(1);
    expect({
      full_name: students[0].full_name,
      date_of_birth: students[0].date_of_birth,
      contact_phone: students[0].contact_phone,
      address: students[0].address,
      notes: students[0].notes,
      grade_level: students[0].grade_level,
    }).toEqual({
      full_name: "Hoàng Thị Mẫu",
      date_of_birth: "2012-03-05",
      contact_phone: "0912345678",
      address: "Sơn Tây",
      notes: "Nhập theo mẫu",
      grade_level: 9,
    });
  } finally {
    fs.rmSync(filledPath, { force: true });
  }
});
