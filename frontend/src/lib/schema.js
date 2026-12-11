// Định nghĩa field và cột cho các màn CRUD dùng chung (ResourcePage).
export const relation = { classes: "classes", schedules: "schedules", enrollments: "enrollments" };

export const staticChoices = {
  status: [["ACTIVE", "Đang học"], ["INACTIVE", "Đã nghỉ"]],
  attendanceStatus: [["PRESENT", "Có mặt"], ["LATE", "Đi trễ"], ["EXCUSED", "Có phép"], ["ABSENT", "Vắng"]],
};

export const schemas = {
  students: { fields: [["full_name", "Họ và tên", "text", true], ["date_of_birth", "Ngày sinh", "date"], ["contact_phone", "Điện thoại liên hệ", "tel"], ["address", "Địa chỉ", "text"], ["notes", "Ghi chú", "textarea"], ["status", "Tình trạng", "status"]], cols: [["full_name", "Họ tên"], ["contact_phone", "Điện thoại"], ["date_of_birth", "Ngày sinh"], ["classes", "Lớp đang học"], ["status", "Tình trạng"]] },
  classes: { fields: [["name", "Tên lớp", "text", true], ["description", "Mô tả", "textarea"], ["monthly_fee_vnd", "Học phí tháng (VND)", "number"]], cols: [["id", "Mã"], ["name", "Lớp"], ["student_count", "Số học sinh"], ["description", "Mô tả"], ["monthly_fee_vnd", "Học phí tháng"], ["teachers", "Giáo viên"], ["is_active", "Tình trạng"]] },
  schedules: { fields: [["class_id", "Lớp", "classes", true], ["starts_at", "Bắt đầu", "datetime-local", true], ["ends_at", "Kết thúc", "datetime-local", true], ["location", "Địa điểm", "text"], ["notes", "Ghi chú", "textarea"]], cols: [["class_name", "Lớp"], ["starts_at", "Bắt đầu"], ["ends_at", "Kết thúc"], ["location", "Địa điểm"]] },
  attendance: { fields: [["schedule_id", "Buổi học", "schedules", true], ["enrollment_id", "Học sinh / lớp", "enrollments", true], ["status", "Tình trạng", "attendanceStatus", true], ["note", "Ghi chú", "text"]], cols: [["full_name", "Học sinh"], ["status", "Chuyên cần"], ["note", "Ghi chú"]] },
  grades: { fields: [["enrollment_id", "Học sinh / lớp", "enrollments", true], ["title", "Tên bài đánh giá", "text", true], ["score", "Điểm", "number", true], ["max_score", "Điểm tối đa", "number", true], ["assessed_at", "Ngày đánh giá", "date", true], ["note", "Ghi chú", "textarea"]], cols: [["full_name", "Học sinh"], ["class_name", "Lớp"], ["title", "Bài đánh giá"], ["score", "Điểm"], ["max_score", "Tối đa"], ["assessed_at", "Ngày"]] },
  payments: { fields: [["enrollment_id", "Học sinh / lớp", "enrollments", true], ["billing_month", "Tháng", "month", true], ["due_amount_vnd", "Số tiền đến hạn (VND)", "number", true], ["paid_amount_vnd", "Số tiền đã thu (VND)", "number", true], ["paid_at", "Ngày thu", "date"], ["note", "Ghi chú", "textarea"]], cols: [["full_name", "Học sinh"], ["class_name", "Lớp"], ["billing_month", "Tháng"], ["due_amount_vnd", "Đến hạn"], ["paid_amount_vnd", "Đã thu"], ["status", "Tình trạng"]] },
  users: { fields: [["username", "Tên đăng nhập", "text", true], ["display_name", "Tên hiển thị", "text", true], ["password", "Mật khẩu (ít nhất 10 ký tự)", "password"]], cols: [["id", "Mã"], ["display_name", "Giáo viên"], ["username", "Tên đăng nhập"], ["is_active", "Tình trạng"]] },
};
