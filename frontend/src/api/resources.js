import { jsonRequest, request } from "./http.js";

export const listResource = (resource, query = "") => request(`/api/${resource}${query ? `?${query}` : ""}`);
export const createResource = (resource, payload) => jsonRequest(`/api/${resource}`, "POST", payload);
export const createSchedules = (payload) => jsonRequest("/api/schedules/bulk", "POST", payload);
export const updateResource = (resource, id, payload) => jsonRequest(`/api/${resource}/${id}`, "PATCH", payload);
export const deleteResource = (resource, id) => request(`/api/${resource}/${id}`, { method: "DELETE" });
