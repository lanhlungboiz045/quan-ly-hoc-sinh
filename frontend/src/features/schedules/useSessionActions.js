import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  cancelSession,
  clearAttendance,
  createResource,
  createSchedules,
  deleteResource,
  markCancelNotified,
  restoreSession,
  setMakeupSkipped,
  undoCancelNotified,
  updateResource,
} from "../../api.js";
import { formatShortDay } from "../../lib/format.js";
import { invalidateRelated } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import { toResourcePayload } from "../resources/formValues.js";

// onDone(id, saved): đã lưu, xóa hay tạo xong và lịch đã tải lại; id là buổi vừa sửa hay xóa, không có khi vừa tạo buổi mới.
// saved là nội dung vừa gửi của biểu mẫu một buổi, chỉ có khi lưu bằng save.
// Báo nghỉ, hoàn tác, chọn không cần bù và xóa điểm danh không gọi onDone: hộp thoại còn mở để làm tiếp.
// save và các việc có câu hỏi lại trả về promise xong khi lịch đã tải lại: null nếu được, lỗi nếu không.
export default function useSessionActions({ onDone }) {
  const { notify } = useSession();
  const client = useQueryClient();
  // Người dùng có thể đã bấm Quay lại trong lúc chờ: gọi onDone của lần render mới nhất.
  const latestDone = useRef(onDone);
  useEffect(() => {
    latestDone.current = onDone;
  });
  // Lượt đang chạy. busy chỉ đổi sau khi render nên hai cú bấm liền nhau phải chặn ngay tại đây.
  const running = useRef(null);

  const mutation = useMutation({
    mutationFn: ({ request }) => request(),
    // Mất mạng thì báo lỗi ngay, không treo chờ có mạng rồi mới gửi.
    networkMode: "always",
    onSuccess: (result, { message, action }) => message && notify(message(result), ...(action ? ["success", action] : [])),
    onError: (error) => notify(error.message, "error"),
    onSettled: (_result, _error, { resources = ["schedules"] }) => invalidateRelated(client, ...resources),
  });
  function run(variables, onSuccess) {
    running.current ??= mutation
      .mutateAsync(variables, { onSuccess })
      .then(() => null, (error) => error) // onError đã báo lỗi.
      .finally(() => {
        running.current = null;
      });
    return running.current;
  }

  // Chạy từ thông báo, có thể sau khi đã rời trang. Thông báo đóng ngay khi bấm nên không bấm lại được:
  // việc khác đang chạy thì chờ xong rồi làm, không bỏ qua.
  async function undo(request) {
    while (running.current) await running.current;
    await run({ request });
  }
  const undoAction = (request) => ({ label: "Hoàn tác", onClick: () => void undo(request) });

  return {
    busy: mutation.isPending,
    // savedMessage(saved): câu báo sau khi lưu buổi thường.
    save(form, savedMessage = () => "Đã lưu thay đổi.") {
      const body = toResourcePayload("schedules", form);
      // Buổi bù đang sửa cũng có makeup_for, nhưng đó chỉ là thông tin để xem.
      const makeup = !form.id && form.makeup_for;
      if (makeup) body.makeup_for = makeup;
      return run(
        {
          request: () => (form.id ? updateResource("schedules", form.id, body) : createResource("schedules", body)),
          message: () => (makeup ? "Đã xếp buổi bù." : savedMessage(body)),
        },
        () => latestDone.current(form.id, body),
      );
    },
    saveWeekly(values) {
      run(
        {
          request: () => createSchedules(values),
          message: ({ created, skipped }) =>
            `Đã tạo ${created} buổi học.${skipped ? ` Bỏ qua ${skipped} buổi trùng giờ.` : ""}`,
        },
        () => latestDone.current(),
      );
    },
    remove(session) {
      return run(
        { request: () => deleteResource("schedules", session.id), message: () => "Đã xóa buổi học." },
        () => latestDone.current(session.id),
      );
    },
    cancel(session, makeupSkipped) {
      return run({ request: () => cancelSession(session.id, makeupSkipped), message: () => "Đã báo nghỉ buổi học." });
    },
    restore(session) {
      return run({ request: () => restoreSession(session.id), message: () => "Đã hoàn tác báo nghỉ." });
    },
    skipMakeup(session, skipped) {
      run({
        request: () => setMakeupSkipped(session.id, skipped),
        message: () => (skipped ? "Đã ghi buổi này không cần bù." : "Đã ghi buổi này cần dạy bù."),
        action: skipped && undoAction(() => setMakeupSkipped(session.id, false)),
      });
    },
    markNotified(session) {
      run({
        request: () => markCancelNotified(session.id),
        message: () => `Đã báo phụ huynh lớp ${session.class_name} nghỉ ngày ${formatShortDay(session.starts_at)}.`,
        action: undoAction(() => undoCancelNotified(session.id)),
      });
    },
    clearAttendance(session) {
      return run({
        request: () => clearAttendance(session.id, session.record_count),
        message: () => "Đã xóa điểm danh của buổi học.",
        resources: ["schedules", "attendance"],
      });
    },
  };
}
