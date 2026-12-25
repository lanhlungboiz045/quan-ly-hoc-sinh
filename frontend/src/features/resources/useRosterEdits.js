import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateResource, updateStudent } from "../../api.js";
import { invalidateRelated, keys } from "../../lib/queries.js";

const MUTATION_KEY = ["roster-edit"];

// Lưu từng ô ngay khi rời ô. Các lần lưu chạy lần lượt (scope) vì máy chủ ghi cả
// hồ sơ mỗi lần: hai ô của cùng một học sinh gửi song song có thể ghi đè nhau.
export default function useRosterEdits(classId, notify) {
  const client = useQueryClient();
  const queryKey = keys.roster(classId);
  const patchRow = (id, update) =>
    client.setQueryData(queryKey, (rows) => rows?.map((row) => (row.id === id ? update(row) : row)));

  const mutation = useMutation({
    mutationKey: MUTATION_KEY,
    scope: { id: "roster-edit" },
    mutationFn: ({ row, field, value }) =>
      field === "highlight"
        ? updateResource("enrollments", row.enrollment_id, { highlight: value })
        : updateStudent(row.id, { [field]: value }),
    onMutate: async ({ row, field, value }) => {
      patchRow(row.id, (current) => ({ ...current, [field]: value }));
      await client.cancelQueries({ queryKey });
      patchRow(row.id, (current) => ({ ...current, [field]: value }));
    },
    onError: (error, { row, field, value }) => {
      patchRow(row.id, (current) => (current[field] === value ? { ...current, [field]: row[field] } : current));
      notify(`Chưa lưu được ô vừa sửa của ${row.full_name}: ${error.message}`, "error");
    },
    // Chỉ tải lại sau lần lưu cuối, để dữ liệu cũ không đè lên ô đang chờ lưu.
    onSettled: () => {
      if (client.isMutating({ mutationKey: MUTATION_KEY }) === 1) return invalidateRelated(client, "students");
    },
  });

  return {
    saveCell: (row, field, value) => mutation.mutate({ row, field, value }),
    setHighlight: (row, value) => mutation.mutate({ row, field: "highlight", value }),
    message: mutation.isPending ? "Đang lưu…" : mutation.isSuccess ? "Đã lưu." : "",
  };
}
