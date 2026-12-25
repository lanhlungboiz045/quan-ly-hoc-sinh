export const adminNav = [["overview", "Tổng quan"], ["students", "Học sinh"], ["classes", "Lớp học"], ["schedules", "Lịch học"], ["attendance", "Chuyên cần"], ["grades", "Điểm"], ["payments", "Học phí"], ["users", "Giáo viên"]];
export const teacherNav = [["students", "Học sinh"], ["attendance", "Chuyên cần"], ["schedules", "Lịch học"]];

export const titles = {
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

// Trang mặc định sau khi đăng nhập, và nơi quay về khi URL trỏ vào màn không có quyền.
export function homePath(role) {
  return role === "ADMIN" ? "/overview" : "/students";
}

export function allowedView(role, view) {
  return navFor(role).some(([id]) => id === view);
}
