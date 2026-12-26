import { useState } from "react";
import ResourceFormDialog from "../resources/ResourceFormDialog.jsx";
import { endAfter } from "./weekState.js";

// form: giá trị ban đầu từ createFormValues hoặc makeupForm; hộp thoại tự giữ phần đang nhập.
export default function SessionFormDialog({ form, classes, busy, onClose, onSubmit }) {
  const [values, setValues] = useState(form);
  const [endEdited, setEndEdited] = useState(false);
  const { duration } = form;
  // Buổi bù đang sửa cũng có makeup_for, nhưng sửa như buổi thường.
  const makeup = !form.id && form.makeup_for;

  function change(key, value) {
    if (key === "ends_at") setEndEdited(true);
    const followStart = makeup && key === "starts_at" && !endEdited;
    setValues((current) => ({ ...current, [key]: value, ...(followStart && { ends_at: endAfter(value, duration) }) }));
  }

  return (
    <ResourceFormDialog
      resource="schedules"
      title={form.title}
      form={values}
      // Buổi bù phải cùng lớp với buổi nghỉ.
      options={{ classes: makeup ? [{ id: form.class_id, name: form.class_name }] : classes }}
      busy={busy}
      onChange={change}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(values);
      }}
    />
  );
}
