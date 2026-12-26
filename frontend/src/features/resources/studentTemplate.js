import { schoolYear } from "../../lib/clock.js";
import { writeStyledFile } from "../../lib/excelFile.js";
import { HEADER_ROWS, rosterSheet, studentFileColumns } from "./rosterExcel.js";

export const STUDENT_TEMPLATE_FILENAME = "mau-nhap-hoc-sinh.xlsx";
export const STUDENT_TEMPLATE_SHEET = "Danh sách học sinh";
export const STUDENT_GUIDE_SHEET = "Hướng dẫn";
const BLANK_ROWS = 100;
const SUBJECTS = ["Toán", "Văn", "Anh"];

// Sheet hướng dẫn cố ý dùng “Họ tên” thay vì “Họ và tên” để không bị nhận nhầm là sheet danh sách.
const GUIDE = [
  "HƯỚNG DẪN ĐIỀN MẪU NHẬP HỌC SINH",
  "",
  "1. Mỗi học sinh một dòng ở sheet “Danh sách học sinh”, bắt đầu từ dòng 5. Chỉ cột Họ tên là bắt buộc.",
  "2. Giữ nguyên các dòng tiêu đề cột. Hết dòng kẻ sẵn thì cứ điền tiếp bên dưới.",
  "3. Ngày sinh: ngày/tháng/năm, ví dụ 10/07/2012.",
  "4. Giới tính: chọn Nam hoặc Nữ.",
  "5. Đang học: lớp ở trường (ví dụ 9A2) và tên trường THCS.",
  "6. Số ĐT liên hệ: di động 10 chữ số. Nhiều số thì cách nhau bằng dấu /, ví dụ 0912345678 / 0987654321.",
  "7. Đăng ký học: điền 1 vào môn học sinh đăng ký. Thêm môn khác bằng cách chèn cột có tiêu đề “Đăng ký học” kèm tên môn, ví dụ Đăng ký học Lý.",
  "8. Lưu file rồi bấm “Nhập Excel” ở trang Học sinh. Trang sẽ cho chọn khối, xem trước và liệt kê ô sai trước khi lưu.",
  "",
  "Học sinh đã có hồ sơ sẽ được bỏ qua. Hai em trùng tên chỉ được tính riêng khi cả ngày sinh và số điện thoại đều khác nhau.",
];

export function createStudentTemplateFile(XLSX, date = new Date()) {
  // Không có cột Khối để thứ tự cột khớp file danh sách lớp; khối được chọn lúc nhập.
  const columns = studentFileColumns(SUBJECTS).filter((column) => column.key !== "grade_level");
  const rangeOf = (key) => {
    const letter = XLSX.utils.encode_col(columns.findIndex((column) => column.key === key) + 1);
    return `${letter}${HEADER_ROWS + 1}:${letter}${HEADER_ROWS + BLANK_ROWS}`;
  };
  const { sheet, layout } = rosterSheet(XLSX, {
    titles: ["DANH SÁCH HỌC SINH", `NĂM HỌC ${schoolYear(date)}`],
    columns,
    rows: Array.from({ length: BLANK_ROWS }, () => columns.map(() => null)),
    kindOf: (column) => (["date_of_birth", "contact_phone"].includes(column.key) ? "input" : "text"),
    choices: [
      { range: rangeOf("gender"), values: ["Nam", "Nữ"], message: "Giới tính là Nam hoặc Nữ." },
    ],
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, STUDENT_TEMPLATE_SHEET);
  const guide = XLSX.utils.aoa_to_sheet(GUIDE.map((line) => [line]));
  guide["!cols"] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(workbook, guide, STUDENT_GUIDE_SHEET);
  return writeStyledFile(XLSX, workbook, [layout, { kindOf: (r) => (r === 0 ? "title" : "plain") }]);
}
