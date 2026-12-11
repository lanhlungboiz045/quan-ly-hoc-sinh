import { request } from "./http.js";

export const reportOverview = (month) => request(`/api/reports/overview?month=${encodeURIComponent(month)}`);
