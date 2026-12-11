import { jsonRequest, request } from "./http.js";

export const getAttendanceSession = (scheduleId) => request(`/api/attendance/session/${scheduleId}`);

export const saveAttendanceSession = (scheduleId, records) => jsonRequest(`/api/attendance/session/${scheduleId}`, "PUT", { records });
