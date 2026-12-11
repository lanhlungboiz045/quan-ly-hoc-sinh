import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import DataTable from "../../src/components/DataTable.jsx";

describe("DataTable", () => {
  it("sorts numeric columns both ways and pages the final row", async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 51 }, (_, index) => {
      const id = 51 - index;
      return { id, name: `Học sinh ${id}` };
    });

    render(
      <DataTable
        caption="Danh sách học sinh"
        columns={[{ key: "id", label: "Mã", numeric: true }, { key: "name", label: "Họ tên" }]}
        rows={rows}
      />,
    );

    const sortButton = screen.getByRole("button", { name: "Sắp xếp theo Mã" });
    await user.click(sortButton);
    expect(screen.getByRole("columnheader", { name: /Mã/ })).toHaveAttribute("aria-sort", "ascending");
    const body = screen.getAllByRole("rowgroup")[1];
    expect(within(within(body).getAllByRole("row")[0]).getByText("1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Sắp xếp theo Mã, tăng dần/ }));
    expect(screen.getByRole("columnheader", { name: /Mã/ })).toHaveAttribute("aria-sort", "descending");
    expect(within(within(body).getAllByRole("row")[0]).getByText("51")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Trang sau" }));
    expect(screen.getByText("51–51 / 51 bản ghi")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByText("Học sinh 1", { exact: true })).toHaveAttribute("data-label", "Họ tên");
  });
});
