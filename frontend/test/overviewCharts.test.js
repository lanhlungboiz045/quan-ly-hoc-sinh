import assert from "node:assert/strict";
import test from "node:test";
import { chartAxisMaximum, chartMaximum, monthAxisLabel } from "../src/features/overview/chartData.js";
import { shiftMonth } from "../src/lib/clock.js";

test("chart scale stays finite for empty or all-zero revenue", () => {
  assert.equal(chartMaximum([]), 1);
  assert.equal(chartMaximum([0, 0]), 1);
  assert.equal(chartMaximum([200000, 500000]), 500000);
  assert.equal(chartAxisMaximum([0, 0]), 1);
  assert.equal(chartAxisMaximum([200000, 500000]), 1000000);
});

test("month labels keep the year when the six-month range crosses January", () => {
  assert.equal(monthAxisLabel("2025-08"), "08/2025");
  assert.equal(monthAxisLabel("2026-01"), "01/2026");
});

test("month navigation crosses year boundaries", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
});
