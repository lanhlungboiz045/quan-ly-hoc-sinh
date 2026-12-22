export function intId(value) {
  if (!/^\d+$/.test(String(value))) return NaN;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : NaN;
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
  constructor(message, status = 400) {
    super(message);
    this.name = "HttpError";
    this.status = status;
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
    return res.status(error.status).json({ error: error.message });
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
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 6 || parsed > 9) throw badRequest("Khối phải từ 6 đến 9 (THCS).");
  return parsed;
}

export function validateMoney(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw badRequest("Số tiền phải là số nguyên VND không âm.");
}
