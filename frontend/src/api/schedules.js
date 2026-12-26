import { jsonRequest, request } from "./http.js";

export function getWeek({ from, classId, teacherId }) {
  const query = new URLSearchParams({ from, ...(classId && { classId }), ...(teacherId && { teacherId }) });
  return request(`/api/schedules/week?${query}`);
}

export const cancelSession = (id, makeupSkipped) => jsonRequest(`/api/schedules/${id}/cancel`, "POST", { makeup_skipped: makeupSkipped });
export const restoreSession = (id) => request(`/api/schedules/${id}/cancel`, { method: "DELETE" });
export const setMakeupSkipped = (id, skipped) => jsonRequest(`/api/schedules/${id}/makeup-skipped`, "PUT", { skipped });
export const markCancelNotified = (id) => request(`/api/schedules/${id}/cancel-notified`, { method: "POST" });
export const undoCancelNotified = (id) => request(`/api/schedules/${id}/cancel-notified`, { method: "DELETE" });
// count: số lượt người dùng đã thấy khi đồng ý xóa; máy chủ từ chối nếu nay đã khác.
export const clearAttendance = (id, count) => request(`/api/attendance/session/${id}?count=${count}`, { method: "DELETE" });
