import { jsonRequest, request } from "./http.js";

export const login = (credentials) => jsonRequest("/api/auth/login", "POST", credentials);
export const logout = () => request("/api/auth/logout", { method: "POST" });
export const currentUser = () => request("/api/auth/me");
