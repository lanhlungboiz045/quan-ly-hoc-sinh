import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createResource, createSchedules, deleteResource, updateResource } from "../../api.js";
import { invalidateRelated } from "../../lib/queries.js";
import { useSession } from "../../lib/session.js";
import { toResourcePayload } from "../resources/formValues.js";

// onDone(id): việc đã xong và lịch đã tải lại; id là buổi vừa sửa hay xóa, không có khi vừa tạo buổi mới.
export default function useSessionActions({ onDone }) {
  const { notify } = useSession();
  const client = useQueryClient();
  // Người dùng có thể đã bấm Quay lại trong lúc chờ: gọi onDone của lần render mới nhất.
  const latestDone = useRef(onDone);
  useEffect(() => {
    latestDone.current = onDone;
  });

  const mutation = useMutation({
    mutationFn: ({ request }) => request(),
    onSuccess: (result, { message }) => notify(message(result)),
    onError: (error) => notify(error.message, "error"),
    onSettled: () => invalidateRelated(client, "schedules"),
  });
  const run = (request, message, id) =>
    mutation.mutate({ request, message }, { onSuccess: () => latestDone.current(id) });

  return {
    busy: mutation.isPending,
    save(form) {
      const body = toResourcePayload("schedules", form);
      run(
        () => (form.id ? updateResource("schedules", form.id, body) : createResource("schedules", body)),
        () => "Đã lưu thay đổi.",
        form.id,
      );
    },
    saveWeekly(values) {
      run(
        () => createSchedules(values),
        ({ created, skipped }) => `Đã tạo ${created} buổi học.${skipped ? ` Bỏ qua ${skipped} buổi trùng giờ.` : ""}`,
      );
    },
    remove(session) {
      run(() => deleteResource("schedules", session.id), () => "Đã xóa buổi học.", session.id);
    },
  };
}
