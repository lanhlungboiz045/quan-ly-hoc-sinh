import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ClassImportDialog from "../../src/features/resources/ClassImportDialog.jsx";

function makePreview(overrides = {}) {
  return {
    fileName: "Lop 9.xlsx",
    skippedSheets: [{ name: "DS ĐK", reason: "Sheet tổng hợp đăng ký, không phải danh sách lớp." }],
    existingStudents: [
      { id: 1, full_name: "Phan Thị Mẫu Anh", status: "ACTIVE", grade_level: 9 },
      { id: 2, full_name: "Học sinh đã nghỉ", status: "INACTIVE", grade_level: 9 },
    ],
    selectedIndex: 0,
    name: "Toán 9A3",
    gradeLevel: 9,
    classes: [
      {
        sheet: "Lớp Toán 9A3",
        suggestedName: "Toán 9A3",
        gradeLevel: 9,
        students: [
          {
            full_name: "Phan Thị Mẫu Anh",
            call_name: "Anh",
            gender: "Nữ",
            date_of_birth: "2012-06-11",
            school_class: "9A2",
            school_name: "Bình Mẫu - CH",
            parent_name: "Phan Văn Mẫu Ba",
            contact_phone: "0900000102",
            registered_subjects: "Toán",
            notes: "",
          },
          {
            full_name: "Nguyễn Văn Mẫu An",
            call_name: "",
            gender: "Nam",
            date_of_birth: "2012-01-20",
            school_class: "8B",
            school_name: "Tân Mẫu",
            parent_name: "Bùi Thị Mẫu Một",
            contact_phone: "0900000101",
            registered_subjects: "Toán",
            notes: "",
          },
        ],
        totalRows: 4,
        duplicates: [
          { full_name: "Phan Thị Mẫu Anh", sheet: "Lớp Toán 9A3", firstSheet: "Lớp Toán 9A3", firstRowNumber: 5, rowNumber: 7 },
        ],
        invalidRows: [
          { sheet: "Lớp Toán 9A3", rowNumber: 8, full_name: "Lê Lỗi", reason: "Ngày sinh không hợp lệ (“31/02/2012”)." },
        ],
      },
      {
        sheet: "Văn 9A2 XT",
        suggestedName: "Văn 9A2 XT",
        gradeLevel: 9,
        students: [
          {
            full_name: "Lê Thị Mẫu Anh",
            call_name: "Anh",
            gender: "Nữ",
            date_of_birth: "2012-10-05",
            school_class: "9A2",
            school_name: "Bình Mẫu - CH",
            parent_name: "Nguyễn Thị Mẫu Hai",
            contact_phone: "0900000104",
            registered_subjects: "Văn",
            notes: "",
          },
        ],
        totalRows: 1,
        duplicates: [],
        invalidRows: [],
      },
    ],
    ...overrides,
  };
}

describe("ClassImportDialog", () => {
  it("shows class roster preview, editable class fields, sheets and counts", () => {
    const onSelectSheet = vi.fn();
    const onNameChange = vi.fn();
    const onGradeLevelChange = vi.fn();
    const onSubmit = vi.fn();
    render(
      <ClassImportDialog
        preview={makePreview()}
        busy={false}
        onSelectSheet={onSelectSheet}
        onNameChange={onNameChange}
        onGradeLevelChange={onGradeLevelChange}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Nhập lớp từ Excel" })).toBeInTheDocument();
    expect(screen.getByText(/đang xem sheet “Lớp Toán 9A3”/)).toBeInTheDocument();
    expect(screen.getByLabelText("Tên lớp")).toHaveValue("Toán 9A3");
    expect(screen.getByLabelText("Khối lớp của lớp")).toHaveValue("9");
    expect(screen.getByLabelText("Chọn sheet lớp")).toHaveValue("0");

    const summary = Object.fromEntries(
      [...screen.getByRole("dialog").querySelectorAll(".import-summary > div")].map((item) => [
        item.querySelector("dt").textContent,
        item.querySelector("dd").textContent,
      ]),
    );
    expect(summary).toEqual({
      "Dòng học sinh trong sheet": "4",
      "Học sinh hợp lệ": "2",
      "Đã có hồ sơ": "1",
      "Trùng trong file": "1",
      "Dòng lỗi": "1",
    });
    expect(screen.getByText("Phan Thị Mẫu Anh")).toBeInTheDocument();
    expect(screen.getByText("Bình Mẫu - CH")).toBeInTheDocument();
    expect(screen.getByText("Bỏ qua 1 dòng trùng họ tên trong sheet")).toBeInTheDocument();
    expect(screen.getByText("Bỏ qua 1 dòng lỗi")).toBeInTheDocument();
    expect(screen.getByText("Bỏ qua 1 sheet không phải danh sách lớp")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Chọn sheet lớp"), { target: { value: "1" } });
    expect(onSelectSheet).toHaveBeenCalledWith(1);
    fireEvent.change(screen.getByLabelText("Tên lớp"), { target: { value: "Văn 9A2 mới" } });
    expect(onNameChange).toHaveBeenCalledWith("Văn 9A2 mới");
    fireEvent.change(screen.getByLabelText("Khối lớp của lớp"), { target: { value: "8" } });
    expect(onGradeLevelChange).toHaveBeenCalledWith(8);
    fireEvent.click(screen.getByRole("button", { name: "Nhập lớp và 2 học sinh" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("disables submitting when the class name is blank or the sheet has no valid students", () => {
    const { rerender } = render(
      <ClassImportDialog
        preview={makePreview({ name: "   " })}
        busy={false}
        onSelectSheet={vi.fn()}
        onNameChange={vi.fn()}
        onGradeLevelChange={vi.fn()}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Nhập lớp và 2 học sinh" })).toBeDisabled();

    rerender(
      <ClassImportDialog
        preview={makePreview({
          rank: 0,
          classes: [{ ...makePreview().classes[0], students: [] }],
        })}
        busy={false}
        onSelectSheet={vi.fn()}
        onNameChange={vi.fn()}
        onGradeLevelChange={vi.fn()}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.getByText("Sheet này không có học sinh hợp lệ để nhập vào lớp.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nhập lớp và 0 học sinh" })).toBeDisabled();
  });
});
