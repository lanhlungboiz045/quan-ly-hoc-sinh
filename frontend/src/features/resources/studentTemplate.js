export const STUDENT_TEMPLATE_FILENAME = "mau-nhap-hoc-sinh.xlsx";
export const STUDENT_TEMPLATE_SHEET = "Danh sách học sinh";
export const STUDENT_GUIDE_SHEET = "Hướng dẫn";
export const STUDENT_TEMPLATE_HEADERS = ["STT", "Họ và tên", "Ngày sinh", "Số ĐT liên hệ", "Địa chỉ", "Ghi chú"];

// Sheet hướng dẫn cố ý dùng “Họ tên” thay vì “Họ và tên” để không bị nhận nhầm là sheet danh sách.
const STUDENT_TEMPLATE_GUIDE = [
  "HƯỚNG DẪN ĐIỀN MẪU NHẬP HỌC SINH",
  "",
  "1. Điền mỗi học sinh vào một dòng ở sheet “Danh sách học sinh”, bắt đầu từ dòng 2.",
  "2. Cột “Họ tên” (cột B) là bắt buộc; giữ nguyên tên các cột tiêu đề của mẫu.",
  "3. Ngày sinh: nhập dạng dd/mm/yyyy (ví dụ 10/07/2012) hoặc yyyy-mm-dd; có thể để trống.",
  "4. Số ĐT liên hệ: nên định dạng ô là Văn bản (Text) để giữ số 0 ở đầu, ví dụ 0900000103. Nếu bị mất số 0 đầu, hệ thống tự khôi phục với số di động 10 chữ số.",
  "5. Địa chỉ và Ghi chú: có thể để trống.",
  "6. Cột STT chỉ để tham khảo, không bắt buộc.",
  "7. Có thể thêm nhiều sheet danh sách; học sinh trùng tên trong file hoặc đã có trong sổ sẽ được bỏ qua.",
  "8. Các sheet có tiêu đề cột bắt đầu bằng “Buổi” (ví dụ Buổi 1, Buổi 21) được coi là sheet điểm danh và sẽ bị bỏ qua.",
  "9. Sau khi điền, lưu file dạng .xlsx rồi bấm nút “Nhập Excel” để xem trước và nhập.",
  "",
  "Ví dụ một dòng dữ liệu:",
  "STT: 1 | Họ tên: Nguyễn Văn An | Ngày sinh: 10/07/2012 | Số ĐT liên hệ: 0900000103 | Địa chỉ: Thôn Mẫu Đông | Ghi chú: Lớp 9A",
];

export function createStudentTemplateWorkbook(XLSX) {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([STUDENT_TEMPLATE_HEADERS]);
  sheet["!cols"] = [{ wch: 6 }, { wch: 28 }, { wch: 14 }, { wch: 16 }, { wch: 28 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(workbook, sheet, STUDENT_TEMPLATE_SHEET);

  const guide = XLSX.utils.aoa_to_sheet(STUDENT_TEMPLATE_GUIDE.map((line) => [line]));
  guide["!cols"] = [{ wch: 120 }];
  XLSX.utils.book_append_sheet(workbook, guide, STUDENT_GUIDE_SHEET);
  return workbook;
}

const EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function downloadExcelFile(filename, data) {
  const url = URL.createObjectURL(new Blob([data], { type: EXCEL_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
