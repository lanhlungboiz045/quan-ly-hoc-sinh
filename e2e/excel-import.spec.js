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
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Sẽ nhập mới" }).locator("dd")).toHaveText("4");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Trùng trong file" }).locator("dd")).toHaveText("1");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Đã có trong sổ" }).locator("dd")).toHaveText("1");
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Dòng lỗi" }).locator("dd")).toHaveText("0");
    await expect(dialog.getByText("Bỏ qua 1 dòng trùng học sinh trong file")).toBeVisible();
    await expect(dialog.getByText(/1 ô sai sẽ để trống/)).toBeVisible();
    await expect(dialog.getByText(/dòng 4: Lê Lỗi — Ngày sinh.*31\/02\/2012/)).toBeVisible();
    await expect(dialog.getByText("Bỏ qua 1 sheet không phải danh sách học sinh")).toBeVisible();
    await expect(dialog.getByRole("row", { name: /Nguyễn Văn An/ })).toContainText("10/07/2012");
    await expect(dialog.getByRole("row", { name: /Nguyễn Văn An/ })).toContainText("0900000103");

    await dialog.getByLabel("Khối lớp áp dụng cho học sinh nhập mới").selectOption("8");
    await dialog.getByRole("button", { name: "Nhập 4 học sinh" }).click();

    const notice = page.locator(".notice").filter({ hasText: "Đã nhập" });
    await expect(notice).toContainText("Đã nhập 4/4 học sinh.");
    await expect(notice).toContainText("Bỏ qua 1 học sinh đã có trong sổ.");
    await expect(notice).toContainText("Bỏ qua 1 dòng trùng trong file.");
    await expect(notice).toContainText("1 ô sai sẽ để trống");

    const response = await page.request.get(new globalThis.URL("/api/students?q=", baseURL).toString());
    expect(response.ok()).toBe(true);
    const students = await response.json();
    expect(students).toHaveLength(5);
    const names = students.map((student) => student.full_name);
    expect(names).toEqual(expect.arrayContaining(["Học sinh đã có E2E", "Nguyễn Văn An", "Trần Bình", "Phan Thị Mẫu Anh"]));
    expect(students.find((student) => student.full_name === "Lê Lỗi").date_of_birth).toBeFalsy();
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
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Đã có trong sổ" }).locator("dd")).toHaveText("5");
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
  const headers = XLSX.utils.sheet_to_json(workbook.Sheets["Danh sách học sinh"], { header: 1, defval: "", raw: true })[2];
  expect(headers.slice(0, 5)).toEqual(["STT", "Họ và tên", "Tên gọi", "Ngày sinh", "Giới tính"]);

  XLSX.utils.sheet_add_aoa(
    workbook.Sheets["Danh sách học sinh"],
    [[1, "Hoàng Thị Mẫu", "Mẫu", "05/03/2012", "Nữ", "8A1", "THCS Mẫu", "Sơn Tây", "Lý Mẫu", "0912345678", 1, "", "", "Nhập theo mẫu"]],
    { origin: "A5" },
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
    await expect(dialog.getByRole("row", { name: /Hoàng Thị Mẫu/ })).toContainText("05/03/2012");
    await expect(dialog.getByRole("row", { name: /Hoàng Thị Mẫu/ })).toContainText("0912345678");

    await dialog.getByLabel("Khối lớp áp dụng cho học sinh nhập mới").selectOption({ label: "Khối 8" });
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
      gender: students[0].gender,
      school_class: students[0].school_class,
      registered_subjects: students[0].registered_subjects,
    }).toEqual({
      full_name: "Hoàng Thị Mẫu",
      date_of_birth: "2012-03-05",
      contact_phone: "0912345678",
      address: "Sơn Tây",
      notes: "Nhập theo mẫu",
      grade_level: 8,
      gender: "Nữ",
      school_class: "8A1",
      registered_subjects: "Toán",
    });

    // File xuất ra nhập lại được: học sinh đã có nên không tạo thêm hồ sơ.
    const [exported] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Xuất Excel" }).click(),
    ]);
    expect(exported.suggestedFilename()).toMatch(/^hoc-sinh-.*\.xlsx$/);
    fs.copyFileSync(await exported.path(), filledPath);
    await page.getByLabel("Nhập danh sách học sinh từ Excel").setInputFiles(filledPath);
    await expect(dialog.locator(".import-summary div").filter({ hasText: "Sẽ nhập mới" }).locator("dd")).toHaveText("0");
  } finally {
    fs.rmSync(filledPath, { force: true });
  }
});

test("admin imports a class roster from Excel, reuses existing student profiles and enrolls idempotently", async ({ page }) => {
  await login(page, baseURL);

  const existingResponse = await page.request.post(new globalThis.URL("/api/students", baseURL).toString(), {
    data: {
      full_name: "Học Sinh Đã Có E2E",
      grade_level: 9,
      contact_phone: "0900000000",
    },
  });
  expect(existingResponse.status()).toBe(201);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["DANH SÁCH HỌC SINH ĐĂNG KÝ HỌC ÔN LỚP 8 LÊN LỚP 9"],
      ["STT", "Họ và tên", "Ngày sinh", "Giới tính", "Đang học", "", "Địa chỉ", "Họ tên bố/mẹ", "Số ĐT liên hệ", "Đăng ký học môn", "", "Ghi chú"],
      ["", "", "", "", "Lớp", "Trường", "", "", "", "Toán", "Văn", ""],
      [1, "Nguyễn Văn Mẫu An", "20/01/2012", "Nam", "8B", "Tân Mẫu", "Thôn Mẫu Đông", "Bùi Thị Mẫu Một", "0900000101", 1, 1, ""],
    ]),
    "DS ĐK",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["DANH SÁCH HỌC SINH ĐK HỌC ÔN NĂM HỌC 2026-2027"],
      ["LỚP TOÁN 9A3"],
      ["STT", "Họ và tên", "", "Ngày sinh", "Giới tính", "Đang học", "", "Địa chỉ", "Họ tên bố/mẹ", "Số ĐT liên hệ", "Đăng ký học Toán", "", "Ghi chú"],
      ["", "", "", "", "", "Lớp", "Trường THCS", "", "", "", "", "", ""],
      [1, "Phan Thị Mẫu Anh", "Anh", 41071, "Nữ", "9A2", "Bình Mẫu - CH", "Thôn Mẫu Bắc", "Phan Văn Mẫu Ba", "0900000102", 1, "", ""],
      [2, "Học Sinh Đã Có E2E", "Có", "2012-05-06", "Nam", "9A1", "Hòa Mẫu", "Thôn Mẫu Đông", "Nguyễn Văn Phụ", "0987654321", 1, "", "Ghi chú mới"],
      [3, "Phan Thị Mẫu Anh", "", "", "", "", "", "", "", "", "", "", ""],
      [4, "Lê Lỗi", "", "31/02/2012", "", "", "", "", "", "", "", "", ""],
      ["Tổng cộng"],
    ]),
    "Lớp Toán 9A3",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["DANH SÁCH HỌC SINH LỚP VĂN 9 Tân Mẫu"],
      ["STT", "Họ và tên", "", "Ngày sinh", "Giới tính", "Đang học", "", "Địa chỉ", "Họ tên bố/mẹ", "Số ĐT liên hệ", "Đăng ký học Văn", "Ghi chú"],
      ["", "", "", "", "", "Lớp", "Trường THCS", "", "", "", "", ""],
      [1, "Lê Thị Mẫu Anh", "Anh", "05/10/2012", "Nữ", "9A2", "Bình Mẫu - CH", "Tân Mẫu", "Nguyễn Thị Mẫu Hai", "0900000104", 1, ""],
    ]),
    "Lớp Văn 9A2",
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["STT", "Họ và tên", "Buổi 21", "Buổi 22"],
      [1, "Phan Thị Mẫu Anh", "", ""],
    ]),
    "ĐD Toán A1",
  );
  const filePath = writeWorkbook(workbook);

  try {
    await page.getByRole("button", { name: "Lớp học" }).click();
    const fileInput = page.getByLabel("Nhập lớp từ Excel");
    await fileInput.setInputFiles(filePath);

    const dialog = page.getByRole("dialog", { name: "Nhập lớp từ Excel" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("2 danh sách lớp trong file");
    await expect(dialog).toContainText("đang xem sheet “Lớp Toán 9A3”");
    await expect(dialog.getByLabel("Tên lớp")).toHaveValue("Toán 9A3");
    await expect(dialog.getByLabel("Khối lớp của lớp")).toHaveValue("9");
    const summaryValue = (label) =>
      dialog.locator(".import-summary div").filter({ hasText: label }).locator("dd");
    await expect(summaryValue("Dòng học sinh trong sheet")).toHaveText("4");
    await expect(summaryValue("Học sinh hợp lệ")).toHaveText("3");
    await expect(summaryValue("Đã có hồ sơ")).toHaveText("1");
    await expect(summaryValue("Trùng trong file")).toHaveText("1");
    await expect(summaryValue("Dòng lỗi")).toHaveText("0");
    await expect(dialog.getByText(/1 ô sai sẽ để trống/)).toBeVisible();
    await expect(dialog.getByText("Bỏ qua 2 sheet không phải danh sách lớp")).toBeVisible();
    const lanAnhRow = dialog.getByRole("row", { name: /Phan Thị Mẫu Anh/ });
    await expect(lanAnhRow).toContainText("Anh");
    await expect(lanAnhRow).toContainText("Nữ");
    await expect(lanAnhRow).toContainText("11/06/2012");
    await expect(lanAnhRow).toContainText("Bình Mẫu - CH");
    await expect(lanAnhRow).toContainText("Phan Văn Mẫu Ba");
    await expect(lanAnhRow).toContainText("Toán");

    await dialog.getByLabel("Chọn sheet lớp").selectOption("1");
    await expect(dialog.getByLabel("Tên lớp")).toHaveValue("Văn 9A2");
    await expect(dialog.getByLabel("Khối lớp của lớp")).toHaveValue("9");
    await expect(summaryValue("Học sinh hợp lệ")).toHaveText("1");
    await dialog.getByLabel("Chọn sheet lớp").selectOption("0");
    await expect(dialog.getByLabel("Tên lớp")).toHaveValue("Toán 9A3");

    await dialog.getByLabel("Tên lớp").fill("Toán 9A3 E2E");
    await dialog.getByRole("button", { name: "Nhập lớp và 3 học sinh" }).click();

    const notice = page.locator(".notice").filter({ hasText: "dùng lại 1 hồ sơ" });
    await expect(notice).toContainText("Đã tạo lớp “Toán 9A3 E2E” (khối 9)");
    await expect(notice).toContainText("nhập mới 2 học sinh");
    await expect(notice).toContainText("dùng lại 1 hồ sơ");
    await expect(notice).toContainText("xếp 3 học sinh vào lớp");

    const classesResponse = await page.request.get(new globalThis.URL("/api/classes", baseURL).toString());
    expect(classesResponse.ok()).toBe(true);
    const classes = await classesResponse.json();
    expect(classes).toHaveLength(1);
    const importedClass = classes[0];
    expect(importedClass).toMatchObject({ name: "Toán 9A3 E2E", grade_level: 9, student_count: 3 });

    const rosterResponse = await page.request.get(
      new globalThis.URL(`/api/students?classId=${importedClass.id}`, baseURL).toString(),
    );
    expect(rosterResponse.ok()).toBe(true);
    const roster = await rosterResponse.json();
    expect(roster.map((student) => student.full_name).sort()).toEqual([
      "Học Sinh Đã Có E2E",
      "Lê Lỗi",
      "Phan Thị Mẫu Anh",
    ]);
    const lanAnh = roster.find((student) => student.full_name === "Phan Thị Mẫu Anh");
    expect({
      call_name: lanAnh.call_name,
      gender: lanAnh.gender,
      date_of_birth: lanAnh.date_of_birth,
      contact_phone: lanAnh.contact_phone,
      address: lanAnh.address,
      school_class: lanAnh.school_class,
      school_name: lanAnh.school_name,
      parent_name: lanAnh.parent_name,
      registered_subjects: lanAnh.registered_subjects,
      grade_level: lanAnh.grade_level,
    }).toEqual({
      call_name: "Anh",
      gender: "Nữ",
      date_of_birth: "2012-06-11",
      contact_phone: "0900000102",
      address: "Thôn Mẫu Bắc",
      school_class: "9A2",
      school_name: "Bình Mẫu - CH",
      parent_name: "Phan Văn Mẫu Ba",
      registered_subjects: "Toán",
      grade_level: 9,
    });
    const reused = roster.find((student) => student.full_name === "Học Sinh Đã Có E2E");
    expect(reused).toMatchObject({
      call_name: "Có",
      gender: "Nam",
      date_of_birth: "2012-05-06",
      contact_phone: "0987654321",
      school_class: "9A1",
      school_name: "Hòa Mẫu",
      parent_name: "Nguyễn Văn Phụ",
      registered_subjects: "Toán",
      notes: "Ghi chú mới",
    });

    const allStudents = await (await page.request.get(new globalThis.URL("/api/students?q=", baseURL).toString())).json();
    const reusedProfile = allStudents.find((student) => student.full_name === "Học Sinh Đã Có E2E");
    expect(reusedProfile.classes.map((item) => item.id)).toEqual([importedClass.id]);

    await fileInput.setInputFiles(filePath);
    await expect(dialog).toBeVisible();
    await expect(summaryValue("Đã có hồ sơ")).toHaveText("3");
    await dialog.getByLabel("Tên lớp").fill("Toán 9A3 E2E");
    await dialog.getByRole("button", { name: "Nhập lớp và 3 học sinh" }).click();

    const repeatedNotice = page.locator(".notice").filter({ hasText: "dùng lại 3 hồ sơ" });
    await expect(repeatedNotice).toContainText("Đã dùng lớp “Toán 9A3 E2E” (khối 9)");
    await expect(repeatedNotice).toContainText("nhập mới 0 học sinh");
    await expect(repeatedNotice).toContainText("dùng lại 3 hồ sơ");
    await expect(repeatedNotice).toContainText("xếp 0 học sinh vào lớp");
    await expect(repeatedNotice).toContainText("3 học sinh đã có trong lớp");

    const classesAfter = await (await page.request.get(new globalThis.URL("/api/classes", baseURL).toString())).json();
    expect(classesAfter).toHaveLength(1);
    expect(classesAfter[0].student_count).toBe(3);
  } finally {
    fs.rmSync(filePath, { force: true });
  }
});
