import Dialog from "../../components/Dialog.jsx";
import MoneyInput from "../../components/MoneyInput.jsx";
import { optionLabel } from "../../lib/format.js";
import { titles } from "../../lib/nav.js";
import { relation, schemas, staticChoices } from "../../lib/schema.js";

export default function ResourceFormDialog({ resource, teacher, form, options, busy, onChange, onClose, onSubmit }) {
  if (!form) return null;
  const schema = schemas[resource];

  function fieldInput([key, title, type, required]) {
    const choices = staticChoices[type];
    if (choices) return <label key={key}>{title}<select required={required} value={form[key] || ""} onChange={(event) => onChange(key, event.target.value)}><option value="">Chọn…</option>{choices.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>;
    const name = relation[type];
    if (name) return <label key={key}>{title}<select required={required} value={form[key] || ""} onChange={(event) => onChange(key, event.target.value)}><option value="">Chọn…</option>{(options[name] || []).map((item) => <option key={item.id} value={item.id}>{optionLabel(item)}</option>)}</select></label>;
    if (resource === "classes" && key === "monthly_fee_vnd") {
      return (
        <label key={key}>
          {title}
          <MoneyInput
            value={form[key] ?? "0"}
            min={0}
            required={required}
            onChange={(value) => onChange(key, value)}
          />
        </label>
      );
    }
    const input = type === "textarea"
      ? <textarea required={required} value={form[key] || ""} onChange={(event) => onChange(key, event.target.value)} />
      : <input type={type} min={type === "number" ? 0 : undefined} step={["score", "max_score"].includes(key) ? "any" : undefined} required={required && !(resource === "users" && form.id && key === "password")} value={form[key] ?? ""} onChange={(event) => onChange(key, event.target.value)} />;
    return <label key={key}>{title}{input}</label>;
  }

  return <Dialog title={form.id ? "Sửa thông tin" : "Thêm mới"} eyebrow={`EduCore · ${titles[resource]}`} initialFocusSelector=".form-grid input, .form-grid select, .form-grid textarea" busy={busy} onClose={onClose}><form onSubmit={onSubmit}><div className="form-grid">{schema.fields.filter(([key]) => !(resource === "students" && teacher && key === "status")).map(fieldInput)}{resource === "classes" && form.id && <label>Tình trạng<select value={form.is_active ? "true" : "false"} onChange={(event) => onChange("is_active", event.target.value === "true")}><option value="true">Đang mở</option><option value="false">Đã khóa</option></select></label>}</div><div className="modal-actions"><button type="button" className="plain-button" disabled={busy} onClick={onClose}>Hủy</button><button disabled={busy}>{busy ? "Đang lưu…" : "Lưu thay đổi"}</button></div></form></Dialog>;
}
