let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: { "content-type": "application/json", ...options.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 && unauthorizedHandler) unauthorizedHandler();
    throw Object.assign(new Error(body.error || "Không thể kết nối máy chủ."), { status: response.status });
  }
  return response.status === 204 ? undefined : response.json();
}

export function jsonRequest(path, method, body) {
  return request(path, { method, body: JSON.stringify(body) });
}
