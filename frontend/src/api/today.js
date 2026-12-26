import { request } from "./http.js";

export const getTodayOverview = () => request("/api/today");
export const markAbsenceNotified = (id) => request(`/api/attendance/${id}/notified`, { method: "POST" });
export const undoAbsenceNotified = (id) => request(`/api/attendance/${id}/notified`, { method: "DELETE" });
