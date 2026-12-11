import { jsonRequest, request } from "./http.js";

export const listPayments = (month, classId) =>
  request(`/api/payments?month=${encodeURIComponent(month)}${classId ? `&classId=${encodeURIComponent(classId)}` : ""}`);

export const generateInvoices = (classId, month) =>
  jsonRequest("/api/payments/generate", "POST", { class_id: classId, billing_month: month });

export const updatePayment = (id, payload) => jsonRequest(`/api/payments/${id}`, "PATCH", payload);
