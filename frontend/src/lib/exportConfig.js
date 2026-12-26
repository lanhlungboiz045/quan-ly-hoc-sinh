import { remainingOf } from "../features/payments/paymentState.js";
import { formatMonth, getToday } from "./clock.js";
import { formatDay, statusNames } from "./format.js";

const student = { label: "Học sinh", width: 26, value: (row) => row.full_name };
const className = { label: "Lớp", width: 18, value: (row) => row.class_name };
const note = { label: "Ghi chú", width: 32, value: (row) => row.note };

// name: tên lớp khi chỉ xuất một lớp, bỏ trống khi xuất cả trung tâm.
export const paymentsExport = (month, name) => ({
  filename: `hoc-phi-${name ? `${name}-` : ""}${month}.xlsx`,
  title: `HỌC PHÍ ${name ? `LỚP ${name}, ` : ""}THÁNG ${formatMonth(month)}`,
  sheet: `Học phí ${month}`,
  columns: [
    student,
    className,
    { label: "Tháng", type: "center", width: 10, value: (row) => formatMonth(row.billing_month) },
    { label: "Đến hạn", type: "money", total: true, value: (row) => Number(row.due_amount_vnd) },
    { label: "Đã thu", type: "money", total: true, value: (row) => Number(row.paid_amount_vnd) },
    { label: "Còn nợ", type: "money", total: true, value: remainingOf },
    { label: "Tình trạng", type: "center", width: 16, value: (row) => statusNames[row.status] || row.status },
    { label: "Ngày thu", type: "date", width: 12, value: (row) => row.paid_at },
    note,
  ],
});

export const gradesExport = (name) => ({
  filename: `diem-${name}-${getToday()}.xlsx`,
  title: "BẢNG ĐIỂM HỌC SINH",
  sheet: "Điểm",
  columns: [
    student,
    className,
    { label: "Bài đánh giá", width: 26, value: (row) => row.title },
    { label: "Điểm", type: "number", width: 8, value: (row) => row.score },
    { label: "Tối đa", type: "number", width: 8, value: (row) => row.max_score },
    { label: "Ngày đánh giá", type: "date", value: (row) => row.assessed_at },
    note,
  ],
});

export const attendanceExport = (schedule) => {
  const day = String(schedule.starts_at).slice(0, 10);
  return {
    filename: `chuyen-can-${schedule.class_name}-${day}.xlsx`,
    title: `CHUYÊN CẦN LỚP ${schedule.class_name}, NGÀY ${formatDay(day)}`,
    sheet: `Chuyên cần ${day}`,
    columns: [
      student,
      { label: "Chuyên cần", type: "center", width: 14, value: (row) => statusNames[row.status] || "" },
      note,
    ],
  };
};
