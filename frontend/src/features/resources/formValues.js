import { getCurrentMonth, getToday } from "../../lib/clock.js";
import { schemas } from "../../lib/schema.js";

// Giờ học đi thẳng dưới dạng giờ địa phương "YYYY-MM-DDTHH:mm:ss", không qua UTC,
// để mở lại form sửa không bị lệch múi giờ.
function toWallClock(value) {
  const [date, time = ""] = String(value).split("T");
  if (!date || !time) return value;
  return `${date}T${time.length === 5 ? `${time}:00` : time}`;
}

export function createFormValues(resource, row) {
  const next = row ? { ...row } : {};
  for (const [key, , type] of schemas[resource].fields) {
    if (next[key] === undefined) next[key] = type === "number" ? "0" : key === "status" ? "ACTIVE" : key === "assessed_at" ? getToday() : key === "billing_month" ? getCurrentMonth() : "";
  }
  if (resource === "users") next.password = "";
  if (resource === "classes") next.is_active = row ? Boolean(row.is_active) : true;
  if (resource === "schedules" && row) {
    next.starts_at = String(row.starts_at).slice(0, 16);
    next.ends_at = String(row.ends_at).slice(0, 16);
  }
  return next;
}

export function toResourcePayload(resource, form, teacher) {
  const body = {};
  for (const [key, , type] of schemas[resource].fields) {
    if (resource === "students" && teacher && key === "status") continue;
    let value = form[key];
    if (type === "gradeLevel") value = value === "" || value == null ? null : Number(value);
    else if (type === "number" || ["class_id", "schedule_id", "enrollment_id"].includes(key)) value = value === "" ? null : Number(value);
    if (type === "datetime-local" && value) value = toWallClock(value);
    body[key] = value ?? "";
  }
  if (resource === "classes") body.is_active = form.is_active;
  if (resource === "users" && !body.password) delete body.password;
  return body;
}
