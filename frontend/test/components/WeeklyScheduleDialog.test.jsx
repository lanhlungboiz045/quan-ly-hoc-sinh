import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import WeeklyScheduleDialog from "../../src/features/schedules/WeeklyScheduleDialog.jsx";

const classes = [{ id: 3, name: "Toán 9" }, { id: 4, name: "Văn 9" }];
const set = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

function open(existing = []) {
  const onSubmit = vi.fn();
  render(<WeeklyScheduleDialog classes={classes} existing={existing} busy={false} onClose={() => {}} onSubmit={onSubmit} />);
  return { user: userEvent.setup(), onSubmit };
}

async function fill(user) {
  await user.selectOptions(screen.getByLabelText("Lớp"), "3");
  await user.click(screen.getByRole("button", { name: "Thứ Hai" }));
  await user.click(screen.getByRole("button", { name: "Thứ Tư" }));
  set("Giờ bắt đầu", "17:30");
  set("Giờ kết thúc", "19:00");
  set("Từ ngày", "2027-01-04");
  set("Đến ngày", "2027-01-13");
}

describe("WeeklyScheduleDialog", () => {
  it("previews the weekly sessions, drops an unticked day and submits the rest", async () => {
    const { user, onSubmit } = open();
    await fill(user);
    expect(screen.getAllByRole("checkbox", { name: /2027/ })).toHaveLength(4);
    await user.click(screen.getByRole("checkbox", { name: /Thứ Tư, 06\/01\/2027/ }));
    await user.click(screen.getByRole("button", { name: "Tạo 3 buổi học" }));
    expect(onSubmit).toHaveBeenCalledWith({
      class_id: 3,
      location: "",
      sessions: ["2027-01-04", "2027-01-11", "2027-01-13"].map((day) => ({ starts_at: `${day}T17:30`, ends_at: `${day}T19:00` })),
    });
  });

  it("allows a different time for each weekday", async () => {
    const { user, onSubmit } = open();
    await fill(user);
    await user.click(screen.getByRole("checkbox", { name: "Mỗi ngày một giờ khác nhau" }));
    set("Giờ bắt đầu Thứ Tư", "08:00");
    set("Giờ kết thúc Thứ Tư", "09:30");
    await user.click(screen.getByRole("button", { name: "Tạo 4 buổi học" }));
    expect(onSubmit.mock.calls[0][0].sessions.slice(0, 2)).toEqual([
      { starts_at: "2027-01-04T17:30", ends_at: "2027-01-04T19:00" },
      { starts_at: "2027-01-06T08:00", ends_at: "2027-01-06T09:30" },
    ]);
  });

  it("leaves out days that already have a session of the same class", async () => {
    const taken = { starts_at: "2027-01-06T18:00:00", ends_at: "2027-01-06T19:30:00" };
    const { user, onSubmit } = open([{ ...taken, class_id: 3 }, { starts_at: "2027-01-04T17:30:00", ends_at: "2027-01-04T19:00:00", class_id: 4 }]);
    await fill(user);
    expect(screen.getByRole("checkbox", { name: /06\/01\/2027.*trùng/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Tạo 3 buổi học" }));
    expect(onSubmit.mock.calls[0][0].sessions).toHaveLength(3);
  });

  it("names a clash with a cancelled session", async () => {
    const { user } = open([
      { class_id: 3, starts_at: "2027-01-04T17:30:00", ends_at: "2027-01-04T19:00:00", cancelled_at: "2026-12-26T02:00:00.000Z" },
      { class_id: 3, starts_at: "2027-01-06T17:30:00", ends_at: "2027-01-06T19:00:00", cancelled_at: "2026-12-26T02:00:00.000Z" },
      { class_id: 3, starts_at: "2027-01-06T18:00:00", ends_at: "2027-01-06T19:30:00", cancelled_at: null },
    ]);
    await fill(user);
    expect(screen.getByRole("checkbox", { name: /04\/01\/2027.*\(đã báo nghỉ\)/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /06\/01\/2027.*\(trùng buổi đã có\)/ })).toBeDisabled();
  });

  it("explains what is missing or wrong instead of submitting", async () => {
    const { user, onSubmit } = open();
    await user.click(screen.getByRole("button", { name: "Tạo buổi học" }));
    expect(screen.getByLabelText("Lớp")).toHaveAccessibleDescription(/bắt buộc/);
    expect(screen.getByText(/Chọn ít nhất một thứ/)).toBeInTheDocument();
    await fill(user);
    set("Giờ kết thúc", "17:00");
    await user.click(screen.getByRole("button", { name: /^Tạo/ }));
    expect(screen.getByText("Giờ kết thúc phải sau giờ bắt đầu.")).toBeInTheDocument();
    set("Giờ kết thúc", "19:00");
    set("Đến ngày", "2026-12-01");
    await user.click(screen.getByRole("button", { name: /^Tạo/ }));
    expect(screen.getByLabelText("Đến ngày")).toHaveAccessibleDescription(/sau/);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
