import { request } from "./http.js";

export const getTodayOverview = () => request("/api/today");
