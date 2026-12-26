import { jsonRequest, request } from "./http.js";

export const assignClassTeachers = (classId, teacherIds) => jsonRequest(`/api/classes/${classId}/teachers`, "PUT", { teacher_ids: teacherIds });
export const importClass = (payload) => jsonRequest("/api/classes/import", "POST", payload);
export const getClass = (classId) => request(`/api/classes/${encodeURIComponent(classId)}`);
export const getClassAttendance = (classId, month) => request(`/api/classes/${encodeURIComponent(classId)}/attendance?month=${encodeURIComponent(month)}`);
export const getClassSessions = (classId) => request(`/api/classes/${encodeURIComponent(classId)}/sessions`);
export const listRoster = (classId) => request(`/api/classes/${classId}/roster`);
export const addRosterStudent = (classId, payload) => jsonRequest(`/api/classes/${classId}/roster`, "POST", payload);
export const leaveEnrollment = (enrollmentId, leftOn) => jsonRequest(`/api/enrollments/${enrollmentId}/leave`, "POST", { left_on: leftOn });
export const setTeacherActive = (teacherId, active) => request(`/api/users/${teacherId}/${active ? "unlock" : "lock"}`, { method: "POST" });
