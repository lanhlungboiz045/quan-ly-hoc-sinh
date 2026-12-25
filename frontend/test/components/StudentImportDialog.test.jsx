import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import StudentImportDialog from "../../src/features/resources/StudentImportDialog.jsx";

function makePreview(overrides = {}) {
  return {
    fileName: "Lop 9.xlsx",
    gradeLevel: 9,
    totalRows: 4,
    sheetsUsed: ["DS ĐK"],
    skippedSheets: [{ name: " ĐD Toán A1", reason: "Sheet điểm danh, không phải danh sách học sinh." }],
    duplicates: [{ full_name: "Trần Bình", sheet: "Lớp phụ", firstSheet: "DS ĐK" }],
    invalidRows: [{ sheet: "DS ĐK", rowNumber: 7, full_name: "Lê Lỗi", reason: "Ngày sinh không hợp lệ." }],
    existingCount: 1,
    fresh: [
      {
        full_name: "Nguyễn Văn An",
        grade_level: 9,
        date_of_birth: "2012-07-10",
        contact_phone: "0900000103",
        address: "Thôn Mẫu Đông",
        notes: "Ghi chú A",
      },
    ],
    ...overrides,
  };
}

describe("StudentImportDialog", () => {
  it("shows the preview counts, lets the user pick a grade and submits", () => {
    const onSubmit = vi.fn();
    const onGradeLevelChange = vi.fn();
    const onClose = vi.fn();
    render(
      <StudentImportDialog
        preview={makePreview()}
        busy={false}
        progress={null}
        onGradeLevelChange={onGradeLevelChange}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Nhập học sinh từ Excel" })).toBeInTheDocument();
    expect(screen.getByText("Nguyễn Văn An")).toBeInTheDocument();
    expect(screen.getByText("10/07/2012")).toBeInTheDocument();
    expect(screen.getByText("Bỏ qua 1 dòng trùng học sinh trong file")).toBeInTheDocument();
    expect(screen.getByText(/Bỏ qua 1 học sinh đã có trong sổ/)).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "8" } });
    expect(onGradeLevelChange).toHaveBeenCalledWith(8);

    fireEvent.click(screen.getByRole("button", { name: "Nhập 1 học sinh" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("lists the cells that will be left blank", () => {
    const warnings = [{ sheet: "DS ĐK", rowNumber: 9, full_name: "Lê Mẫu", reason: "Giới tính chỉ nhận Nam hoặc Nữ." }];
    render(<StudentImportDialog preview={makePreview({ warnings })} onGradeLevelChange={vi.fn()} onClose={vi.fn()} onSubmit={vi.fn()} />);
    expect(screen.getByText(/1 ô sai sẽ để trống/)).toBeInTheDocument();
    expect(screen.getByText(/dòng 9: Lê Mẫu — Giới tính/)).toBeInTheDocument();
  });

  it("disables submitting when every row is a duplicate or already exists", () => {
    render(
      <StudentImportDialog
        preview={makePreview({ fresh: [], existingCount: 3 })}
        busy={false}
        progress={null}
        onGradeLevelChange={vi.fn()}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByText(/Không còn học sinh mới để nhập/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nhập 0 học sinh" })).toBeDisabled();
  });

  it("shows import progress while saving", () => {
    render(
      <StudentImportDialog
        preview={makePreview()}
        busy
        progress={{ done: 1, total: 3 }}
        onGradeLevelChange={vi.fn()}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getAllByText(/Đang nhập 1\/3 học sinh/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Hủy" })).toBeDisabled();
  });
});
