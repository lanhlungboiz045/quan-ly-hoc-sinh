import { useState } from "react";
import ResourceFormDialog from "../resources/ResourceFormDialog.jsx";

// form: giá trị ban đầu từ createFormValues; hộp thoại tự giữ phần đang nhập.
export default function SessionFormDialog({ form, classes, title, busy, onClose, onSubmit }) {
  const [values, setValues] = useState(form);
  return (
    <ResourceFormDialog
      resource="schedules"
      title={title}
      form={values}
      options={{ classes }}
      busy={busy}
      onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(values);
      }}
    />
  );
}
