import { checkField, checkRecord, localToday, rules } from "../shared/validation.js";

const DAY_MS = 86_400_000;

export function intId(value) {
  return checkField({ type: "id", label: "Mã" }, value).value || NaN;
}

// Kiểm tra dữ liệu gửi lên theo shared/validation.js; sai thì báo lỗi đầu tiên với mã 400.
// Máy chủ có thể chạy theo giờ UTC nên "hôm nay" được nới thêm một ngày.
export function validated(resource, body, { prefix = "", ...options } = {}) {
  const today = localToday(new Date(Date.now() + DAY_MS));
  const { values, errors } = checkRecord(resource, body ?? {}, { ...options, today });
  const [message] = Object.values(errors);
  if (message) throw badRequest(prefix + message);
  return values;
}

export function requireIntId(value, label = "Mã bản ghi") {
  const id = intId(value);
  if (!Number.isInteger(id)) throw badRequest(`${label} không hợp lệ.`);
  return id;
}

export function optionalIntId(value, label = "Mã bản ghi") {
  if (value === undefined || value === null || value === "") return undefined;
  return requireIntId(value, label);
}

export class HttpError extends Error {
  // details: dữ liệu thêm trả kèm câu báo lỗi, ví dụ danh sách ô sai.
  constructor(message, status = 400, details = {}) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

export function badRequest(message) {
  return new HttpError(message, 400);
}

export function failure(res, error) {
  if (typeof error?.code === "string" && (error.code.startsWith("23") || error.code === "22001")) {
    return res.status(409).json({ error: "Bản ghi đang được sử dụng hoặc vi phạm quy tắc dữ liệu." });
  }
  if (error instanceof HttpError) {
    return res.status(error.status).json({ ...error.details, error: error.message });
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Dữ liệu gửi lên không hợp lệ." });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: "Dữ liệu gửi lên vượt quá giới hạn cho phép." });
  }
  console.error("Unhandled request error:", error);
  return res.status(500).json({ error: "Đã xảy ra lỗi máy chủ." });
}

export function wrap(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (error) {
      failure(res, error);
    }
  };
}

export function requiredString(value, label) {
  if (typeof value !== "string" || !value.trim()) throw badRequest(`${label} là bắt buộc.`);
  return value.trim();
}

export function gradeLevel(value) {
  const result = checkField(rules.students.grade_level, value);
  if (result.error) throw badRequest(result.error);
  return result.value;
}
