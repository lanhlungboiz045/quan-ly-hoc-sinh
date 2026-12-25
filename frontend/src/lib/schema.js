// Định nghĩa field và cột cho các màn CRUD dùng chung (ResourcePage).
export const relation = { classes: "classes", schedules: "schedules", enrollments: "enrollments" };

export const staticChoices = {
  gender: [["Nam", "Nam"], ["Nữ", "Nữ"]],
  status: [["ACTIVE", "Đang học"], ["INACTIVE", "Đã nghỉ"]],
  gradeLevel: Array.from({ length: 4 }, (_, index) => {
    const grade = String(index + 6);
    return [grade, `Khối ${grade}`];
  }),
  attendanceStatus: [["PRESENT", "Có mặt"], ["LATE", "Đi trễ"], ["EXCUSED", "Có phép"], ["ABSENT", "Vắng"]],
};

export const schemas = {
  students: { fields: [["full_name", "Họ và tên", "text", true], ["call_name", "Tên gọi", "text"], ["gender", "Giới tính", "gender"], ["grade_level", "Khối", "gradeLevel", true], ["date_of_birth", "Ngày sinh", "date"], ["contact_phone", "Điện thoại liên hệ", "tel"], ["address", "Địa chỉ", "text"], ["school_class", "Lớp", "text"], ["school_name", "Trường THCS", "text"], ["parent_name", "Họ tên bố/mẹ", "text"], ["registered_subjects", "Đăng ký học", "text"], ["notes", "Ghi chú", "textarea"], ["status", "Tình trạng", "status"]], cols: [["full_name", "Họ tên"], ["grade_level", "Khối"], ["contact_phone", "Điện thoại"], ["date_of_birth", "Ngày sinh"], ["classes", "Lớp đang học"], ["status", "Tình trạng"]] },
  classes: { fields: [["name", "Tên lớp", "text", true], ["grade_level", "Khối", "gradeLevel", true], ["description", "Mô tả", "textarea"], ["monthly_fee_vnd", "Học phí tháng (VND)", "number"]], cols: [["name", "Lớp"], ["grade_level", "Khối"], ["student_count", "Số học sinh"], ["is_active", "Tình trạng"]] },
  schedules: { fields: [["class_id", "Lớp", "classes", true], ["starts_at", "Bắt đầu", "datetime-local", true], ["ends_at", "Kết thúc", "datetime-local", true], ["location", "Địa điểm", "text"], ["notes", "Ghi chú", "textarea"]], cols: [["class_name", "Lớp"], ["starts_at", "Bắt đầu"], ["ends_at", "Kết thúc"], ["location", "Địa điểm"]] },
  attendance: { fields: [["schedule_id", "Buổi học", "schedules", true], ["enrollment_id", "Học sinh / lớp", "enrollments", true], ["status", "Tình trạng", "attendanceStatus", true], ["note", "Ghi chú", "text"]], cols: [["full_name", "Học sinh"], ["status", "Chuyên cần"], ["note", "Ghi chú"]] },
  grades: { fields: [["enrollment_id", "Học sinh / lớp", "enrollments", true], ["title", "Tên bài đánh giá", "text", true], ["score", "Điểm", "number", true], ["max_score", "Điểm tối đa", "number", true], ["assessed_at", "Ngày đánh giá", "date", true], ["note", "Ghi chú", "textarea"]], cols: [["full_name", "Học sinh"], ["class_name", "Lớp"], ["title", "Bài đánh giá"], ["score", "Điểm"], ["max_score", "Tối đa"], ["assessed_at", "Ngày"]] },
  payments: { fields: [["enrollment_id", "Học sinh / lớp", "enrollments", true], ["billing_month", "Tháng", "month", true], ["due_amount_vnd", "Số tiền đến hạn (VND)", "number", true], ["paid_amount_vnd", "Số tiền đã thu (VND)", "number", true], ["paid_at", "Ngày thu", "date"], ["note", "Ghi chú", "textarea"]], cols: [["full_name", "Học sinh"], ["class_name", "Lớp"], ["billing_month", "Tháng"], ["due_amount_vnd", "Đến hạn"], ["paid_amount_vnd", "Đã thu"], ["status", "Tình trạng"]] },
  users: { fields: [["username", "Tên đăng nhập", "text", true], ["display_name", "Tên hiển thị", "text", true], ["password", "Mật khẩu (ít nhất 10 ký tự)", "password"]], cols: [["display_name", "Giáo viên"], ["username", "Tên đăng nhập"], ["is_active", "Tình trạng"]] },
};
