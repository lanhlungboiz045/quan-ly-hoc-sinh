async function api(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", ...options?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Không thể kết nối máy chủ.");
  }
  return response.status === 204 ? undefined : response.json();
}

export function listStudents(query = "") {
  return api(`/api/students?q=${encodeURIComponent(query)}`);
}

export function createStudent(student) {
  return api("/api/students", { method: "POST", body: JSON.stringify(student) });
}

export function updateStudent(id, student) {
  return api(`/api/students/${id}`, { method: "PUT", body: JSON.stringify(student) });
}

export function deleteStudent(id) {
  return api(`/api/students/${id}`, { method: "DELETE" });
}
