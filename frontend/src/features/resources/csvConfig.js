import { show } from "../../lib/format.js";

export function csvConfig(resource) {
  return {
    students: {
      name: "hoc-sinh",
      headers: [
        "Mã học sinh",
        "Họ tên",
        "Khối",
        "Ngày sinh",
        "Điện thoại liên hệ",
        "Địa chỉ",
        "Ghi chú",
        "Tình trạng",
        "Lớp đang học",
      ],
      values: (row) => [
        row.id,
        row.full_name,
        row.grade_level ? `Khối ${row.grade_level}` : "",
        row.date_of_birth,
        row.contact_phone,
        row.address,
        row.notes,
        show(row, "status"),
        show(row, "classes"),
      ],
    },
    attendance: {
      name: "chuyen-can",
      headers: [
        "Mã buổi học",
        "Lớp",
        "Thời gian học",
        "Mã học sinh",
        "Họ tên",
        "Chuyên cần",
        "Ghi chú",
        "Thời gian ghi nhận",
      ],
      values: (row) => [
        row.schedule_id,
        row.class_name,
        row.starts_at,
        row.student_id,
        row.full_name,
        show(row, "status"),
        row.note,
        row.recorded_at,
      ],
    },
    grades: {
      name: "diem",
      headers: ["Mã đánh giá", "Họ tên", "Lớp", "Bài đánh giá", "Điểm", "Điểm tối đa", "Ngày đánh giá", "Ghi chú"],
      values: (row) => [
        row.id,
        row.full_name,
        row.class_name,
        row.title,
        row.score,
        row.max_score,
        row.assessed_at,
        row.note,
      ],
    },
    payments: {
      name: "hoc-phi",
      headers: ["Mã khoản thu", "Họ tên", "Lớp", "Tháng", "Đến hạn", "Đã thu", "Tình trạng", "Ngày thu", "Ghi chú"],
      values: (row) => [
        row.id,
        row.full_name,
        row.class_name,
        row.billing_month,
        row.due_amount_vnd,
        row.paid_amount_vnd,
        show(row, "status"),
        row.paid_at,
        row.note,
      ],
    },
  }[resource];
}
