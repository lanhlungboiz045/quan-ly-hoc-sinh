let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export async function request(path, options = {}) {
  // Mỗi lần đăng nhập có một handler riêng: 401 về muộn của phiên trước không được đóng phiên mới.
  const sessionHandler = unauthorizedHandler;
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: { "content-type": "application/json", ...options.headers },
  }).catch((cause) => {
    // Lượt tải bị hủy không phải lỗi mạng: giữ nguyên để nơi gọi nhận ra.
    if (cause?.name === "AbortError") throw cause;
    throw new Error("Không thể kết nối máy chủ.", { cause });
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 && sessionHandler && sessionHandler === unauthorizedHandler) sessionHandler();
    throw Object.assign(new Error(body.error || "Không thể kết nối máy chủ."), {
      status: response.status,
      // Danh sách ô sai khi lưu cả bảng một lượt.
      ...(body.cells && { cells: body.cells }),
    });
  }
  return response.status === 204 ? undefined : response.json();
}

export function jsonRequest(path, method, body) {
  return request(path, { method, body: JSON.stringify(body) });
}
