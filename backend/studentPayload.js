import { isValidDate } from "./dates.js";
import { badRequest, gradeLevel } from "./http.js";

const textFields = [
  "full_name",
  "call_name",
  "gender",
  "date_of_birth",
  "contact_phone",
  "address",
  "school_class",
  "school_name",
  "parent_name",
  "registered_subjects",
  "notes",
];

function normalizeGender(value) {
  if (typeof value !== "string") return "";
  const text = value.trim().replace(/\s+/g, " ");
  if (/^nam$/i.test(text)) return "Nam";
  if (/^(nữ|nu)$/i.test(text)) return "Nữ";
  return text;
}

export function studentPayload(body = {}) {
  const data = Object.fromEntries(
    textFields.map((key) => [
      key,
      typeof body[key] === "string" ? body[key].trim() : "",
    ]),
  );
  data.gender = normalizeGender(body.gender);
  data.grade_level = gradeLevel(body.grade_level);
  return data;
}

export function validateOptionalDate(value, label) {
  if (value === undefined || value === null || value === "") return;
  if (!isValidDate(value)) throw badRequest(`${label} phải theo định dạng YYYY-MM-DD.`);
}
