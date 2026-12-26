export const adminNav = [["today", "Hôm nay"], ["schedules", "Lịch học"], ["classes", "Lớp học"], ["students", "Học sinh"], ["grades", "Điểm"], ["payments", "Học phí"], ["users", "Giáo viên"], ["overview", "Tổng quan"]];
export const teacherNav = [["today", "Hôm nay"], ["schedules", "Lịch học"], ["classes", "Lớp học"], ["students", "Học sinh"]];

export const titles = {
  today: "Hôm nay",
  overview: "Tổng quan hệ thống",
  students: "Danh sách học sinh",
  classes: "Lớp học",
  schedules: "Lịch học",
  attendance: "Điểm danh theo buổi",
  grades: "Điểm số",
  payments: "Quản lý học phí",
  users: "Quản lý giáo viên",
};

// Tên gọi một mục trong danh sách, dùng cho số lượng và tiêu đề biểu mẫu.
export const itemNames = {
  students: "học sinh",
  classes: "lớp học",
  schedules: "buổi học",
  attendance: "lượt điểm danh",
  grades: "bài đánh giá",
  payments: "khoản học phí",
  users: "giáo viên",
};

export function navFor(role) {
  return role === "ADMIN" ? adminNav : teacherNav;
}

// Các thẻ của trang lớp theo vai trò: [đoạn đường dẫn sau /classes/:classId, tên]. Thẻ mới cần thêm route cùng đoạn trong App.jsx.
export function classTabs(role) {
  return [["", "Học sinh"], ["attendance", "Chuyên cần"], ["grades", "Điểm"], ...(role === "ADMIN" ? [["payments", "Học phí"]] : []), ["schedule", "Lịch học"]];
}

// Trang mặc định sau khi đăng nhập, và nơi quay về khi URL trỏ vào màn không có quyền.
export function homePath() {
  return "/today";
}

// Màn điểm danh không có mục riêng trên thanh bên: nó được mở từ trang Hôm nay hoặc Lịch học.
export function navView(view) {
  return view === "attendance" ? "today" : view;
}

export function allowedView(role, view) {
  return navFor(role).some(([id]) => id === navView(view));
}
