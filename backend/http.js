export function intId(value) {
  return /^\d+$/.test(String(value)) && Number(value) > 0 ? Number(value) : NaN;
}

export function failure(res, error) {
  if (error?.code?.startsWith("SQLITE_CONSTRAINT")) {
    return res.status(409).json({ error: "Bản ghi đang được sử dụng hoặc vi phạm quy tắc dữ liệu." });
  }
  if (error instanceof TypeError || error instanceof RangeError) {
    return res.status(400).json({ error: "Dữ liệu gửi lên không hợp lệ." });
  }
  return res.status(400).json({ error: error?.message || "Dữ liệu gửi lên không hợp lệ." });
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
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label} là bắt buộc.`);
  return value.trim();
}

export function gradeLevel(value) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 6 || parsed > 9) throw new Error("Khối phải từ 6 đến 9 (THCS).");
  return parsed;
}

export function validateMoney(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Số tiền phải là số nguyên VND không âm.");
}
