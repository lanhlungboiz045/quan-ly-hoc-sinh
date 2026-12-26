import { checkField, rules } from "../../../../shared/validation.js";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addRosterStudent } from "../../api.js";
import { invalidateRelated } from "../../lib/queries.js";
import { cleanText } from "./excelImport.js";

export default function RosterAddForm({ classId, notify }) {
  const client = useQueryClient();
  const inputRef = useRef(null);
  const [name, setName] = useState("");
  const [duplicate, setDuplicate] = useState("");
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: (payload) => addRosterStudent(classId, payload),
    onSuccess: async (student) => {
      setName("");
      setDuplicate("");
      notify(`Đã thêm ${student.full_name} vào lớp.`);
      inputRef.current?.focus();
      await invalidateRelated(client, "students");
    },
    onError: (error, payload) => {
      if (error.status === 409 && !payload.allow_duplicate) setDuplicate(payload.full_name);
      else notify(error.message, "error");
    },
  });

  function add(allowDuplicate) {
    if (!cleanText(name) || mutation.isPending) return;
    const { value: fullName, error: wrongName } = checkField(rules.students.full_name, name);
    setError(wrongName || "");
    if (wrongName) return;
    mutation.mutate({
      full_name: fullName,
      call_name: fullName.split(" ").at(-1),
      ...(allowDuplicate && { allow_duplicate: true }),
    });
  }

  return (
    <form
      className="roster-add"
      onSubmit={(event) => {
        event.preventDefault();
        add(false);
      }}
    >
      <label>
        <span className="sr-only">Họ và tên học sinh mới</span>
        <input
          ref={inputRef}
          value={name}
          placeholder="Gõ họ tên học sinh mới…"
          autoComplete="off"
          onChange={(event) => {
            setName(event.target.value);
            setDuplicate("");
            setError("");
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "roster-add-error" : undefined}
        />
      </label>
      <button type="submit" className="plain-button" disabled={mutation.isPending || !name.trim()}>
        Thêm vào lớp
      </button>
      {error && (
        <p className="field-error" id="roster-add-error" role="alert">
          {error}
        </p>
      )}
      {duplicate && (
        <p role="alert">
          Đã có hồ sơ tên “{duplicate}”. Nếu là em đó, mở “Thêm” ở đầu trang rồi chọn “Xếp học sinh”. Nếu là em khác trùng tên:{" "}
          <button type="button" className="text-action" onClick={() => add(true)}>
            Tạo hồ sơ mới
          </button>
        </p>
      )}
    </form>
  );
}
