import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ResourceTable from "../../src/features/resources/ResourceTable.jsx";
import SchedulesPage from "../../src/features/schedules/SchedulesPage.jsx";
import { schemas } from "../../src/lib/schema.js";
import { SessionContext } from "../../src/lib/session.js";

const api = vi.hoisted(() => ({ listResource: vi.fn() }));

vi.mock("../../src/api.js", async (importOriginal) => ({ ...(await importOriginal()), ...api }));

describe("SchedulesPage", () => {
  beforeEach(() => {
    api.listResource.mockImplementation(async (name) => (name === "schedules"
      ? [
        { id: 8, class_id: 3, class_name: "Toán 8", starts_at: "2026-10-10T19:00:00", ends_at: "2026-10-10T20:00:00" },
        { id: 5, class_id: 3, class_name: "Toán 8", starts_at: "2025-10-10T17:30:00", ends_at: "2025-10-10T19:00:00" },
      ]
      : []));
  });

  it.each(["ADMIN", "TEACHER"])("links every session, however old, to its attendance sheet for %s", async (role) => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <SessionContext.Provider value={{ user: { id: 1, role }, notify: vi.fn() }}>
          <MemoryRouter>
            <SchedulesPage />
          </MemoryRouter>
        </SessionContext.Provider>
      </QueryClientProvider>,
    );

    const link = await screen.findByRole("link", { name: "Điểm danh Toán 8 lúc 19:00 ngày 10/10/2026" });
    expect(link).toHaveAttribute("href", "/attendance?session=8");
    expect(link).toHaveTextContent(/^Điểm danh$/);
    expect(screen.getByRole("link", { name: "Điểm danh Toán 8 lúc 17:30 ngày 10/10/2025" })).toHaveAttribute("href", "/attendance?session=5");
  });

  it.each(["payments", "students", "users", "classes"])("adds no attendance link to %s", (resource) => {
    render(
      <MemoryRouter>
        <ResourceTable resource={resource} schema={schemas[resource]} rows={[{ id: 1 }]} user={{ role: "ADMIN" }} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
