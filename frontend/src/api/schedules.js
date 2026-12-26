import { request } from "./http.js";

export function getWeek({ from, classId, teacherId }) {
  const query = new URLSearchParams({ from, ...(classId && { classId }), ...(teacherId && { teacherId }) });
  return request(`/api/schedules/week?${query}`);
}
