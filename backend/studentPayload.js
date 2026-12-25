import { rules } from "../shared/validation.js";
import { badRequest, validated } from "./http.js";

const profileFields = Object.keys(rules.students).filter((key) => key !== "status");
const sameValue = (left, right) => String(left ?? "") === String(right ?? "");

// existing: hồ sơ đang lưu. Trường không gửi lên hoặc không đổi được giữ nguyên, để hồ sơ cũ
// chưa đúng quy tắc vẫn sửa được từng ô.
export function studentPayload(body, { existing, prefix } = {}) {
  const data = { ...existing, ...body };
  const skip = existing && ((key) => sameValue(data[key], existing[key]));
  return validated("students", data, { fields: profileFields, prefix, ...(skip && { skip }) });
}

export function highlightValue(value) {
  const highlight = value ?? "";
  if (!["", "YELLOW", "GREEN"].includes(highlight)) throw badRequest("Màu đánh dấu không hợp lệ.");
  return highlight;
}
