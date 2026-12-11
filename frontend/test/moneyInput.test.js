import assert from "node:assert/strict";
import test from "node:test";
import { digitsOnly, formatVndInput, parseVndInput } from "../src/components/moneyInput.js";

test("formats VND digits in Vietnamese groups and strips pasted separators", () => {
  assert.equal(formatVndInput("500000"), "500.000");
  assert.equal(formatVndInput("5 0a0.000"), "500.000");
  assert.equal(digitsOnly("-500.000 ₫"), "500000");
  assert.equal(parseVndInput("500.000"), 500000);
});

test("empty, zero-padded and unsafe amounts have safe integer results", () => {
  assert.equal(formatVndInput(""), "");
  assert.equal(formatVndInput("000500000"), "500.000");
  assert.equal(parseVndInput("9007199254740992"), 0);
  assert.equal(Number.isSafeInteger(parseVndInput("9007199254740992")), true);
});
