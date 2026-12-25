import assert from "node:assert/strict";
import { test } from "node:test";
import { createFormValues, toResourcePayload } from "../src/features/resources/formValues.js";
import { staticChoices } from "../src/lib/schema.js";

test("grade choices are limited to middle-school levels", () => {
  assert.deepEqual(staticChoices.gradeLevel.map(([value]) => value), ["6", "7", "8", "9"]);
});

test("createFormValues supplies resource defaults without replacing existing values", () => {
  const student = createFormValues("students");
  assert.equal(student.status, "ACTIVE");
  assert.equal(student.full_name, "");

  const existingClass = createFormValues("classes", { id: 7, name: "Toán 8", is_active: 0 });
  assert.equal(existingClass.name, "Toán 8");
  assert.equal(existingClass.is_active, false);
  assert.equal(existingClass.grade_level, "");
});

test("toResourcePayload coerces schema fields and preserves class state", () => {
  const input = { class_id: "3", starts_at: "2026-12-05T08:30", ends_at: "2026-12-05T10:00", location: "P. 1", notes: "" };
  assert.deepEqual(toResourcePayload("schedules", input, false), {
    class_id: 3,
    starts_at: "2026-12-05T08:30:00",
    ends_at: "2026-12-05T10:00:00",
    location: "P. 1",
    notes: "",
  });
  assert.deepEqual(toResourcePayload("classes", { name: "Toán 8", grade_level: "8", description: "", monthly_fee_vnd: "450000", is_active: false }, false), {
    name: "Toán 8",
    grade_level: 8,
    description: "",
    monthly_fee_vnd: 450000,
    is_active: false,
  });
});

test("schedule form keeps the same local time when reopened", () => {
  const row = { id: 5, class_id: 2, starts_at: "2026-12-10T19:00:00", ends_at: "2026-12-10T20:30:00", location: "P. 2", notes: "" };
  const form = createFormValues("schedules", row);
  assert.equal(form.starts_at, "2026-12-10T19:00");
  assert.equal(form.ends_at, "2026-12-10T20:30");

  const payload = toResourcePayload("schedules", form, false);
  assert.equal(payload.starts_at, row.starts_at);
  assert.equal(payload.ends_at, row.ends_at);
});

test("toResourcePayload coerces student khối and prevents teacher status changes", () => {
  assert.deepEqual(
    toResourcePayload(
      "students",
      {
        full_name: "An",
        call_name: "Bé",
        gender: "Nữ",
        grade_level: "7",
        date_of_birth: "",
        contact_phone: "",
        address: "",
        school_class: "7A",
        school_name: "Hòa Mẫu",
        parent_name: "Nguyễn Văn Phụ Huynh",
        registered_subjects: "Toán",
        notes: "",
        status: "INACTIVE",
      },
      true,
    ),
    {
      full_name: "An",
      call_name: "Bé",
      gender: "Nữ",
      grade_level: 7,
      date_of_birth: "",
      contact_phone: "",
      address: "",
      school_class: "7A",
      school_name: "Hòa Mẫu",
      parent_name: "Nguyễn Văn Phụ Huynh",
      registered_subjects: "Toán",
      notes: "",
    },
  );
});

test("toResourcePayload omits blank passwords", () => {
  assert.deepEqual(toResourcePayload("users", { username: "giaovien", display_name: "Cô An", password: "" }, false), {
    username: "giaovien",
    display_name: "Cô An",
  });
});
