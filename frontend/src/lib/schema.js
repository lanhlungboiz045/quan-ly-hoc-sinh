// Định nghĩa field và cột cho các màn CRUD dùng chung (ResourcePage).
export const staticChoices = {
  gender: [["Nam", "Nam"], ["Nữ", "Nữ"]],
  status: [["ACTIVE", "Đang học"], ["INACTIVE", "Đã nghỉ"]],
  gradeLevel: Array.from({ length: 4 }, (_, index) => {
    const grade = String(index + 6);
    return [grade, `Khối ${grade}`];
  }),
};

export const schemas = {
  students: { fields: [["full_name", "Họ và tên", "text", true], ["call_name", "Tên gọi", "text"], ["gender", "Giới tính", "gender"], ["grade_level", "Khối", "gradeLevel", true], ["date_of_birth", "Ngày sinh", "date"], ["contact_phone", "Điện thoại liên hệ", "tel"], ["address", "Địa chỉ", "text"], ["school_class", "Lớp", "text"], ["school_name", "Trường THCS", "text"], ["parent_name", "Họ tên bố/mẹ", "text"], ["registered_subjects", "Đăng ký học", "text"], ["notes", "Ghi chú", "textarea"], ["status", "Tình trạng", "status"]], cols: [["full_name", "Họ tên"], ["grade_level", "Khối"], ["contact_phone", "Điện thoại"], ["date_of_birth", "Ngày sinh"], ["classes", "Lớp đang học"], ["status", "Tình trạng"]] },
  classes: { fields: [["name", "Tên lớp", "text", true], ["grade_level", "Khối", "gradeLevel", true], ["description", "Mô tả", "textarea"], ["monthly_fee_vnd", "Học phí tháng (VND)", "number"]], cols: [["name", "Lớp"], ["grade_level", "Khối"], ["student_count", "Số học sinh"], ["is_active", "Tình trạng"]] },
  schedules: { fields: [["class_id", "Lớp", "classes", true], ["starts_at", "Bắt đầu", "datetime-local", true], ["ends_at", "Kết thúc", "datetime-local", true], ["location", "Địa điểm", "text"], ["notes", "Ghi chú", "textarea"]] },
  users: { fields: [["username", "Tên đăng nhập", "text", true], ["display_name", "Tên hiển thị", "text", true], ["password", "Mật khẩu (ít nhất 10 ký tự)", "password"]], cols: [["display_name", "Giáo viên"], ["username", "Tên đăng nhập"], ["is_active", "Tình trạng"]] },
};
