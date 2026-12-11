import { jsonRequest, request } from "./http.js";

export const listStudents = (query = "", classId) => request(`/api/students?q=${encodeURIComponent(query)}${classId ? `&classId=${encodeURIComponent(classId)}` : ""}`);
export const createStudent = (student) => jsonRequest("/api/students", "POST", student);
export const updateStudent = (id, student) => jsonRequest(`/api/students/${id}`, "PATCH", student);
export const deleteStudent = (id) => request(`/api/students/${id}`, { method: "DELETE" });
