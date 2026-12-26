import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SessionList from "../../src/features/today/SessionList.jsx";
import TodayPage from "../../src/features/today/TodayPage.jsx";

const api = vi.hoisted(() => ({ getTodayOverview: vi.fn() }));

vi.mock("../../src/api.js", () => api);

const session = {
  id: 1,
  class_id: 3,
  class_name: "Toán 9A",
  starts_at: "2026-12-26T17:30:00",
  ends_at: "2026-12-26T19:00:00",
  location: "Phòng 2",
  student_count: 12,
  marked_count: 0,
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TodayPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TodayPage", () => {
  beforeEach(() => {
    api.getTodayOverview.mockResolvedValue({
      date: "2026-12-26",
      sessions: [session],
      next_session: null,
      unfinished: [],
    });
  });

  it("links each session to its attendance sheet", async () => {
    renderPage();

    expect(await screen.findByRole("link", { name: "Điểm danh Toán 9A lúc 17:30" })).toHaveAttribute(
      "href",
      "/attendance?session=1",
    );
    expect(screen.getByRole("heading", { level: 2, name: "Buổi học" })).toBeInTheDocument();
  });

  it("shows a loading state until the sessions arrive", () => {
    api.getTodayOverview.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByLabelText("Đang tải dữ liệu")).toHaveAttribute("aria-busy", "true");
  });
});

describe("SessionList", () => {
  function renderList(props) {
    return render(
      <MemoryRouter>
        <SessionList label="Buổi học" {...props} />
      </MemoryRouter>,
    );
  }

  it.each([
    [0, 0, "Chưa có học sinh", "Xem buổi"],
    [12, 0, "12 em", "Điểm danh"],
    [12, 5, "5/12 em", "Điểm danh"],
    [12, 12, "Đã điểm danh", "Xem lại"],
  ])("with %i students and %i marked shows %s and %s", (student_count, marked_count, status, action) => {
    renderList({ sessions: [{ ...session, student_count, marked_count }] });

    const item = within(screen.getByRole("list", { name: "Buổi học" })).getByRole("listitem");
    expect(within(item).getByText(status)).toBeInTheDocument();
    expect(within(item).getByRole("link", { name: `${action} Toán 9A lúc 17:30` })).toHaveTextContent(action);
    expect(item).toHaveTextContent("17:30 – 19:00");
    expect(item).toHaveTextContent("Phòng 2");
    expect(item).not.toHaveTextContent("26/12");
  });

  it("shows the weekday and date, also in the link name, when asked", () => {
    renderList({ sessions: [session], showDate: true });

    expect(screen.getByText("Thứ Bảy 26/12")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Điểm danh Toán 9A lúc 17:30 ngày 26/12" })).toBeInTheDocument();
  });
});
