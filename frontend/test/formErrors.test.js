import assert from "node:assert/strict";
import { test } from "node:test";
import { createFormValues, formErrors } from "../src/features/resources/formValues.js";

test("form errors name every wrong field, including empty required ones", () => {
  const student = { ...createFormValues("students"), contact_phone: "0901" };
  assert.deepEqual(Object.keys(formErrors("students", student, createFormValues("students"))), ["full_name", "grade_level", "contact_phone"]);
  const teacher = createFormValues("users");
  assert.deepEqual(Object.keys(formErrors("users", teacher, teacher)), ["username", "display_name", "password"]);
  const grade = { ...createFormValues("grades"), enrollment_id: "1", title: "Bài 1", score: "", max_score: "10" };
  assert.deepEqual(Object.keys(formErrors("grades", grade, createFormValues("grades"))), ["score"]);
});

test("values that were already stored do not block editing other fields", () => {
  const row = createFormValues("students", { id: 1, full_name: "Lê An", grade_level: 9, contact_phone: "0901", status: "ACTIVE" });
  assert.deepEqual(formErrors("students", { ...row, address: "Thôn Đông" }, row), {});
  assert.deepEqual(Object.keys(formErrors("students", { ...row, contact_phone: "0902" }, row)), ["contact_phone"]);
  const user = createFormValues("users", { id: 2, username: "cô an", display_name: "Cô An" });
  assert.deepEqual(formErrors("users", user, user), {});
});
