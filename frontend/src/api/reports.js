import { request } from "./http.js";

export const reportOverview = (month) => request(`/api/reports/overview?month=${encodeURIComponent(month)}`);
export const reportTrends = (month) => request(`/api/reports/trends?month=${encodeURIComponent(month)}`);
