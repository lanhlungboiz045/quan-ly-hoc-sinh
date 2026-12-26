import { QueryClient } from "@tanstack/react-query";

export const OPTION_STALE_MS = 5 * 60 * 1000;

// Mỗi phiên đăng nhập sở hữu một client riêng, không dùng cache của tài khoản trước.
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
}

export const keys = {
  today: ["today"],
  overview: (month) => ["overview", month],
  trends: (month) => ["reports", "trends", month],
  payments: (month, classId) => ["payments", month, String(classId || "")],
  schedules: ["resource", "schedules"],
  week: (from, classId, teacherId) => ["week", from, String(classId || ""), String(teacherId || "")],
  resource: (name, filter = "") => ["resource", name, ...(filter ? [filter] : [])],
  students: (query, classId) => ["students", query || "", ...(classId ? [String(classId)] : [])],
  // Nằm dưới ["students"] để tự làm mới cùng mọi thay đổi học sinh và xếp lớp.
  roster: (classId) => ["students", "", String(classId), "roster"],
  // Mọi phần của trang một lớp (đầu trang và từng thẻ) nằm dưới ["class"] để làm mới cùng lúc.
  classPart: (classId, part, ...rest) => ["class", String(classId), part, ...rest],
  option: (name) => ["option", name],
  attendanceSession: (scheduleId) => ["attendance-session", String(scheduleId || "")],
};

// Chỉ làm mới dữ liệu thực sự phụ thuộc vào nghiệp vụ vừa thay đổi.
// Query chưa mở chỉ bị đánh dấu stale; không gửi request tải mọi màn.
export function affectedKeys(resource) {
  const own = [keys.resource(resource), keys.option(resource)];
  const overview = ["overview"];
  const trends = ["reports", "trends"];
  const classPages = ["class"];
  const weeks = ["week"];
  const enrollmentDependencies = [
    keys.resource("enrollments"),
    keys.option("enrollments"),
    keys.resource("classes"),
    keys.option("classes"),
    ["students"],
    ["attendance-session"],
    ["payments"],
    classPages,
    weeks,
    overview,
    keys.today,
  ];
  switch (resource) {
    case "students":
      return [...own, ["students"], ...enrollmentDependencies];
    case "enrollments":
      return enrollmentDependencies;
    case "classes":
      return [
        ...own,
        ["students"],
        keys.schedules,
        keys.option("schedules"),
        keys.option("enrollments"),
        ["attendance-session"],
        ["payments"],
        classPages,
        weeks,
        overview,
        keys.today,
      ];
    case "assignment":
      return [keys.resource("classes"), keys.option("classes"), keys.schedules, keys.option("schedules"), ["students"], classPages, weeks, keys.today];
    case "users":
      return [...own, keys.resource("classes"), keys.option("classes"), classPages, weeks];
    case "schedules":
      return [...own, ["attendance-session"], classPages, weeks, overview, trends, keys.today];
    case "attendance":
      return [...own, ["attendance-session"], classPages, weeks, overview, trends, keys.today];
    case "grades":
      return [classPages, overview];
    case "payments":
      return [...own, ["payments"], classPages, overview, trends, keys.today];
    default:
      return own;
  }
}

export async function invalidateRelated(client, ...resources) {
  const seen = new Set();
  await Promise.all(
    resources
      .flatMap(affectedKeys)
      .filter((key) => {
        const encoded = JSON.stringify(key);
        if (seen.has(encoded)) return false;
        seen.add(encoded);
        return true;
      })
      .map((queryKey) => client.invalidateQueries({ queryKey })),
  );
}

export function toggledRow(resource, row) {
  return ["classes", "users"].includes(resource)
    ? { ...row, is_active: row.is_active ? 0 : 1 }
    : { ...row, status: row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" };
}

// Lưu snapshot mọi view (kể cả kết quả tìm kiếm) rồi sửa cache ngay. Rollback
// theo đúng snapshot, không đoán lại trạng thái khi server từ chối.
export async function optimisticToggle(client, resource, row) {
  const prefixes =
    resource === "students"
      ? [["students"], keys.option("students")]
      : [keys.resource(resource), keys.option(resource)];
  await Promise.all(prefixes.map((queryKey) => client.cancelQueries({ queryKey })));
  const snapshots = prefixes.flatMap((queryKey) => client.getQueriesData({ queryKey }));
  const next = toggledRow(resource, row);
  for (const [key, rows] of snapshots) {
    if (Array.isArray(rows))
      client.setQueryData(
        key,
        rows.map((item) => (item.id === row.id ? { ...item, ...next } : item)),
      );
  }
  return snapshots;
}

export function restoreSnapshots(client, snapshots = []) {
  for (const [key, data] of snapshots) client.setQueryData(key, data);
}
