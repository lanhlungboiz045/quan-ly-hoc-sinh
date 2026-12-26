import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassAttendanceTab from "../../src/features/classes/ClassAttendanceTab.jsx";
import ClassPage from "../../src/features/classes/ClassPage.jsx";
import ClassScheduleTab from "../../src/features/classes/ClassScheduleTab.jsx";
import { getCurrentMonth } from "../../src/lib/clock.js";
import { createQueryClient } from "../../src/lib/queries.js";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({ getClass: vi.fn(), getClassAttendance: vi.fn(), getClassSessions: vi.fn() }));

vi.mock("../../src/api.js", () => api);

function renderTab(path, role = "TEACHER") {
  const router = createMemoryRouter(
    [
      {
        path: "/classes/:classId",
        element: <ClassPage />,
        children: [
          { path: "attendance", element: <ClassAttendanceTab /> },
          { path: "schedule", element: <ClassScheduleTab /> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SessionContext.Provider value={{ user: { id: 1, role }, notify: vi.fn() }}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
  return { router };
}

const december = {
  month: "2026-12",
  sessions: [
    { id: 1, starts_at: "2026-12-05T17:30:00" },
    { id: 2, starts_at: "2026-12-12T08:00:00" },
    { id: 3, starts_at: "2026-12-12T17:30:00" },
    { id: 4, starts_at: "2026-12-19T17:30:00" },
    { id: 5, starts_at: "2026-12-26T17:30:00" },
  ],
  students: [
    { student_id: 1, full_name: "Nguyễn An", left_on: null, statuses: { 1: "PRESENT", 2: "ABSENT", 3: "LATE", 4: "EXCUSED", 5: "" } },
    { student_id: 2, full_name: "Trần Bình", left_on: "2026-12-10", statuses: { 1: "ABSENT" } },
  ],
};

const session = (id, startsAt, extra) => ({
  id, class_id: 8, class_name: "Toán 8", starts_at: startsAt, ends_at: `${startsAt.slice(0, 11)}19:00:00`, location: "", student_count: 2, marked_count: 0, ...extra,
});

const openAttendance = async (path = "/classes/8/attendance?month=2026-12") => {
  const context = renderTab(path);
  const table = await screen.findByRole("table", { name: "Chuyên cần tháng 12/2026" });
  return { ...context, table };
};

// Chữ của từng ô trong một dòng, không kể ô tên đầu dòng.
const cellTexts = (table, name) =>
  within(within(table).getByRole("rowheader", { name: new RegExp(name) }).closest("tr"))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  api.getClass.mockResolvedValue({ id: 8, name: "Toán 8", grade_level: 8, is_active: true, student_count: 2, teachers: [], next_session: null, attendance_session_id: null });
  api.getClassAttendance.mockImplementation(async (_id, month) => (month === "2026-12" ? december : { month, sessions: [], students: [] }));
});

describe("class attendance tab", () => {
  it("shows one row per student and one linked column per session", async () => {
    const { table } = await openAttendance();

    expect(api.getClassAttendance).toHaveBeenCalledWith("8", "2026-12");
    expect(within(table).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["Nguyễn An", "Trần BìnhĐã nghỉ"]);
    const links = within(table).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual([
      "Mở điểm danh ngày 05/12/2026 lúc 17:30",
      "Mở điểm danh ngày 12/12/2026 lúc 08:00",
      "Mở điểm danh ngày 12/12/2026 lúc 17:30",
      "Mở điểm danh ngày 19/12/2026 lúc 17:30",
      "Mở điểm danh ngày 26/12/2026 lúc 17:30",
    ]);
    expect(links[0]).toHaveAttribute("href", "/attendance?session=1");
    // Giờ chỉ hiện ở đầu cột khi một ngày có nhiều buổi.
    expect(links.map((link) => link.textContent)).toEqual(["05/12", "12/1208:00", "12/1217:30", "19/12", "26/12"]);
    for (const header of within(table).getAllByRole("columnheader")) expect(header).toHaveAttribute("scope", "col");
    expect(screen.getByRole("region", { name: "Bảng chuyên cần tháng 12/2026" })).toHaveAttribute("tabindex", "0");
  });

  it("writes every status as a word and counts absences and excused absences apart", async () => {
    const { table } = await openAttendance();

    expect(cellTexts(table, "Nguyễn An")).toEqual(["Có", "Vắng", "Trễ", "Phép", "–Chưa điểm danh", "1", "1"]);
    expect(within(table).getByText("–")).toHaveAttribute("aria-hidden", "true");
  });

  it("leaves a cell blank when the student was not in the class that day", async () => {
    const { table } = await openAttendance();

    expect(cellTexts(table, "Trần Bình")).toEqual(["Vắng", "", "", "", "", "1", "0"]);
  });

  it("says when the month has no session", async () => {
    renderTab("/classes/8/attendance?month=2026-11");

    expect(await screen.findByText("Tháng 11/2026 lớp không có buổi học.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says when the month has sessions but no students", async () => {
    api.getClassAttendance.mockResolvedValue({ month: "2026-12", sessions: december.sessions, students: [] });
    renderTab("/classes/8/attendance?month=2026-12");

    expect(await screen.findByText("Chưa có học sinh nào trong các buổi của tháng này.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("keeps the chosen month in the URL and falls back on an invalid one", async () => {
    const user = userEvent.setup();
    const { router } = await openAttendance();
    let resolve;
    api.getClassAttendance.mockImplementationOnce(() => new Promise((done) => (resolve = done)));

    await user.click(screen.getByRole("button", { name: "Tháng trước" }));

    expect(router.state.location.search).toBe("?month=2026-11");
    expect(router.state.historyAction).toBe("REPLACE");
    // Đang tải tháng mới thì không hiện bảng của tháng cũ.
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Đang tải dữ liệu")).toBeInTheDocument();
    resolve({ month: "2026-11", sessions: [], students: [] });
    expect(await screen.findByText("Tháng 11/2026 lớp không có buổi học.")).toBeInTheDocument();
  });

  it("uses the current month for an invalid month in the URL", async () => {
    renderTab("/classes/8/attendance?month=2026-13");

    await waitFor(() => expect(api.getClassAttendance).toHaveBeenCalledWith("8", getCurrentMonth()));
  });
});

describe("class schedule tab", () => {
  // Ngày của máy chủ cố ý khác xa đồng hồ thật: chia theo ngày của trình duyệt thì test phải hỏng.
  const openSchedule = (sessions) => {
    api.getClassSessions.mockResolvedValue({ date: "2031-03-15", sessions });
    return renderTab("/classes/8/schedule");
  };
  const links = (name) => within(screen.getByRole("list", { name })).getAllByRole("link").map((link) => link.getAttribute("aria-label"));

  it("splits sessions into today, upcoming and past by the server's date", async () => {
    openSchedule([
      session(5, "2031-03-29T17:30:00"),
      session(4, "2031-03-22T17:30:00"),
      session(3, "2031-03-15T17:30:00"),
      session(2, "2031-03-08T17:30:00", { marked_count: 2 }),
      session(1, "2031-03-01T17:30:00"),
    ]);

    await screen.findByRole("list", { name: "Hôm nay" });

    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["Hôm nay", "Sắp tới", "Đã qua"]);
    expect(links("Hôm nay")).toEqual(["Điểm danh Toán 8 lúc 17:30"]);
    expect(links("Sắp tới")).toEqual(["Xem buổi Toán 8 lúc 17:30 ngày 22/03/2031", "Xem buổi Toán 8 lúc 17:30 ngày 29/03/2031"]);
    expect(links("Đã qua")).toEqual(["Xem lại Toán 8 lúc 17:30 ngày 08/03/2031", "Điểm danh Toán 8 lúc 17:30 ngày 01/03/2031"]);
    expect(screen.getByText("Thứ Bảy 08/03/2031")).toBeInTheDocument();
    expect(screen.queryByText(/chưa xếp bù/)).not.toBeInTheDocument();
  });

  it("counts cancelled sessions without a makeup in the schedule tab", async () => {
    const makeup = { id: 1, starts_at: "2031-03-22T17:30:00" };
    openSchedule([
      session(5, "2031-03-29T17:30:00", { cancelled: true }),
      session(4, "2031-03-14T17:30:00", { cancelled: true }),
      session(3, "2031-03-13T17:30:00", { cancelled: true, makeup }),
      session(2, "2031-03-12T17:30:00", { cancelled: true, makeup_skipped: true }),
      session(1, "2031-03-11T17:30:00"),
    ]);

    expect(await screen.findByText("2 buổi nghỉ chưa xếp bù")).toBeInTheDocument();
  });

  it("shows ten past sessions until asked for all", async () => {
    const user = userEvent.setup();
    openSchedule(Array.from({ length: 12 }, (_, index) => session(12 - index, `2026-11-${String(12 - index).padStart(2, "0")}T17:30:00`)));

    await screen.findByRole("list", { name: "Đã qua" });
    expect(screen.queryByRole("list", { name: "Hôm nay" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Sắp tới" })).not.toBeInTheDocument();
    expect(links("Đã qua")).toHaveLength(10);

    await user.click(screen.getByRole("button", { name: "Xem cả 12 buổi đã qua" }));

    expect(links("Đã qua")).toHaveLength(12);
    expect(screen.queryByRole("button", { name: /buổi đã qua/ })).not.toBeInTheDocument();
    // Nút vừa biến mất: focus sang buổi đầu tiên mới hiện.
    expect(screen.getByRole("link", { name: /ngày 02\/11\/2026/ })).toHaveFocus();
  });

  it("points to the schedule page when the class has no session", async () => {
    openSchedule([]);

    expect(await screen.findByText("Lớp chưa có buổi học.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mở Lịch học" })).toHaveAttribute("href", "/schedules");
  });
});

describe("class tab errors", () => {
  it.each([
    ["attendance?month=2026-12", "getClassAttendance", "Không tải được chuyên cần.", december, "table"],
    ["schedule", "getClassSessions", "Không tải được lịch học của lớp.", { date: "2026-12-26", sessions: [session(1, "2026-12-26T17:30:00")] }, "list"],
  ])("offers retry when a tab fails to load (%s)", async (path, call, message, data, role) => {
    const user = userEvent.setup();
    api[call].mockRejectedValueOnce(new Error("lỗi")).mockResolvedValueOnce(data);
    renderTab(`/classes/8/${path}`, "ADMIN");

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    // Đầu trang và thanh thẻ vẫn còn khi một thẻ lỗi.
    expect(screen.getByRole("heading", { name: "Toán 8" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chuyên cần" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lịch học" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Thử lại" }));

    expect(await screen.findByRole(role)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
