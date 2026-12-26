import { useRef, useState } from "react";
import { MAX_MONEY_VND } from "../../../../shared/validation.js";
import Dialog from "../../components/Dialog.jsx";
import MoneyInput from "../../components/MoneyInput.jsx";
import { optionLabel } from "../../lib/format.js";
import { itemNames } from "../../lib/nav.js";
import { relation, schemas, staticChoices } from "../../lib/schema.js";
import { formErrors } from "./formValues.js";

function choicesFor(type, value, options) {
  if (relation[type]) return (options[relation[type]] || []).map((item) => [item.id, optionLabel(item)]);
  const choices = staticChoices[type];
  // Hồ sơ cũ có thể ghi giới tính ngoài danh sách; vẫn hiện ra để người dùng thấy mà sửa.
  const unknown = type === "gender" && value && !choices.some(([key]) => key === value);
  return unknown ? [...choices, [value, value]] : choices;
}

function FormBody({ resource, teacher, form, options, busy, onChange, onClose, onSubmit }) {
  const [original] = useState(form);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const formRef = useRef(null);
  const errors = formErrors(resource, form, original, teacher);
  const fields = schemas[resource].fields.filter(([key]) => !(resource === "students" && teacher && key === "status"));

  function submit(event) {
    const [firstWrong] = Object.keys(errors);
    if (!firstWrong) return onSubmit(event);
    event.preventDefault();
    setSubmitted(true);
    formRef.current.querySelector(`[data-field="${firstWrong}"] :is(input, select, textarea)`)?.focus();
  }

  function control([key, , type, required], error, errorId) {
    const props = {
      "aria-required": required || undefined,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": error ? errorId : undefined,
      onChange: (event) => onChange(key, event.target.value),
    };
    const choices = choicesFor(type, form[key], options);
    if (choices) {
      return (
        <select {...props} value={form[key] || ""}>
          <option value="">Chọn…</option>
          {choices.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      );
    }
    if (key === "monthly_fee_vnd") {
      return (
        <MoneyInput
          value={form[key] ?? "0"}
          max={MAX_MONEY_VND}
          ariaDescribedby={props["aria-describedby"]}
          onChange={(value) => onChange(key, value)}
        />
      );
    }
    if (type === "textarea") return <textarea {...props} value={form[key] || ""} />;
    return <input {...props} type={type} step={type === "number" ? "any" : undefined} value={form[key] ?? ""} />;
  }

  function fieldInput(field) {
    const [key, title] = field;
    const error = (submitted || touched[key]) && errors[key];
    const errorId = `${resource}-${key}-error`;
    return (
      <div
        key={key}
        className="form-field"
        data-field={key}
        onBlur={(event) => {
          // Ô còn trống thì chờ tới lúc lưu mới báo, để bấm qua các ô không bị nhắc sớm.
          if (event.target.value) setTouched((current) => ({ ...current, [key]: true }));
        }}
      >
        <label>
          {title}
          {control(field, error, errorId)}
        </label>
        {error && (
          <p className="field-error" id={errorId}>
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <form ref={formRef} noValidate onSubmit={submit}>
      <div className="form-grid">
        {fields.map(fieldInput)}
        {resource === "classes" && form.id && (
          <label>
            Tình trạng
            <select
              value={form.is_active ? "true" : "false"}
              onChange={(event) => onChange("is_active", event.target.value === "true")}
            >
              <option value="true">Đang mở</option>
              <option value="false">Đã khóa</option>
            </select>
          </label>
        )}
      </div>
      <div className="modal-actions">
        <button type="button" className="plain-button" disabled={busy} onClick={onClose}>
          Hủy
        </button>
        <button disabled={busy}>{busy ? "Đang lưu…" : "Lưu thay đổi"}</button>
      </div>
    </form>
  );
}

export default function ResourceFormDialog(props) {
  const { resource, form, title, busy, onClose } = props;
  if (!form) return null;
  return (
    <Dialog
      title={title || `${form.id ? "Sửa" : "Thêm"} ${itemNames[resource]}`}
      initialFocusSelector=".form-grid input, .form-grid select, .form-grid textarea"
      busy={busy}
      onClose={onClose}
    >
      <FormBody {...props} />
    </Dialog>
  );
}
