import assert from "node:assert/strict";
import process from "node:process";
import { test } from "node:test";
import { formatLongDay, formatShortDay, formatWeekday } from "../src/lib/format.js";

test("formatLongDay keeps the calendar day in every time zone", () => {
  const original = process.env.TZ;
  try {
    for (const zone of ["America/Los_Angeles", "Asia/Ho_Chi_Minh"]) {
      process.env.TZ = zone;
      assert.equal(formatLongDay("2026-12-26"), "Thứ Bảy, 26/12/2026", zone);
      assert.equal(formatLongDay("2027-01-01"), "Thứ Sáu, 01/01/2027", zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("formatWeekday reads the calendar day of a local timestamp", () => {
  assert.equal(formatWeekday("2026-12-26T23:30:00"), "Thứ Bảy");
  assert.equal(formatWeekday("2027-01-03"), "Chủ Nhật");
});

test("formatShortDay leaves out the year", () => {
  assert.equal(formatShortDay("2026-12-26T23:30:00"), "26/12");
  assert.equal(formatShortDay(""), "—");
});
