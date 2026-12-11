// Chuyển đổi giữa "location" của react-router và "view + tham số lọc" mà các màn dùng.
// Với hash router, react-router đã tách sẵn: location.pathname = "/payments",
// location.search = "?month=2026-12&class=2". Hash thô của trình duyệt là "#/payments?...".

export function parseHash(hash) {
  const raw = String(hash || "").replace(/^#\/?/, "").split("?")[0];
  return raw.split("/").filter(Boolean)[0] || "";
}

export function parseQuery(search) {
  return Object.fromEntries(new URLSearchParams(String(search || "").replace(/^\?/, "")));
}

// Tên màn học lấy từ pathname của router ("/payments" -> "payments").
export function viewFromLocation(location) {
  return String(location?.pathname || "").replace(/^\/+/, "").split("/")[0] || "overview";
}

// Tham số lọc lấy từ search của router.
export function paramsFromLocation(location) {
  return parseQuery(location?.search || "");
}

// Ghép view + params thành chuỗi `to` cho navigate. Bỏ tham số rỗng để URL gọn.
export function toPath(view, params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `/${view}?${query}` : `/${view}`;
}
