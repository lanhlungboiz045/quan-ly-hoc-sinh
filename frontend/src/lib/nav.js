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
