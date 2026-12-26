import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Dialog from "../../src/components/Dialog.jsx";

describe("Dialog", () => {
  it("takes the focus back once the button that was pressed has been disabled", async () => {
    const view = (busy) => <Dialog title="Buổi học" busy={busy} onClose={() => {}}><button disabled={busy}>Không cần bù</button></Dialog>;
    const { rerender } = render(view(false));
    await waitFor(() => expect(screen.getByRole("button", { name: "Đóng" })).toHaveFocus());
    // Trình duyệt bỏ tiêu điểm của nút bị khóa, jsdom thì không.
    document.activeElement.blur();
    rerender(view(true));
    rerender(view(false));
    expect(screen.getByRole("dialog")).toHaveFocus();
  });
});
