import assert from "node:assert/strict";
import { test } from "node:test";
import { nextFocusable } from "../src/components/dialogFocus.js";

test("nextFocusable wraps Tab and Shift+Tab inside a dialog", () => {
  assert.equal(nextFocusable(3, 2, false), 0);
  assert.equal(nextFocusable(3, 0, true), 2);
  assert.equal(nextFocusable(3, 1, false), 2);
  assert.equal(nextFocusable(3, 1, true), 0);
});

test("nextFocusable has no target without focusable controls", () => {
  assert.equal(nextFocusable(0, 0, false), -1);
});
