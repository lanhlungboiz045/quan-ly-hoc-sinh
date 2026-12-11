async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: { "content-type": "application/json", ...options.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Không thể kết nối máy chủ.");
  }
  return response.status === 204 ? undefined : response.json();
}

export function request(path, options) { return api(path, options); }
export const login = (credentials) => api("/api/auth/login", { method: "POST", body: JSON.stringify(credentials) });
export const logout = () => api("/api/auth/logout", { method: "POST" });
export const currentUser = () => api("/api/auth/me");
export const listStudents = (query = "", classId) => api(`/api/students?q=${encodeURIComponent(query)}${classId ? `&classId=${encodeURIComponent(classId)}` : ""}`);
export const createStudent = (student) => api("/api/students", { method: "POST", body: JSON.stringify(student) });
export const updateStudent = (id, student) => api(`/api/students/${id}`, { method: "PATCH", body: JSON.stringify(student) });
export const deleteStudent = (id) => api(`/api/students/${id}`, { method: "DELETE" });
export const listResource = (resource, query = "") => api(`/api/${resource}${query ? `?${query}` : ""}`);
export const createResource = (resource, payload) => api(`/api/${resource}`, { method: "POST", body: JSON.stringify(payload) });
export const updateResource = (resource, id, payload) => api(`/api/${resource}/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
export const deleteResource = (resource, id) => api(`/api/${resource}/${id}`, { method: "DELETE" });
