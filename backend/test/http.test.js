import assert from "node:assert/strict";
import { test } from "node:test";
import { badRequest, failure, intId, optionalIntId, requireIntId } from "../http.js";

function response() {
  return {
    statusCode: 0,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("failure returns validation and constraint errors without exposing internals", () => {
  const invalidResponse = response();
  failure(invalidResponse, badRequest("Tên lớp là bắt buộc."));
  assert.equal(invalidResponse.statusCode, 400);
  assert.deepEqual(invalidResponse.body, { error: "Tên lớp là bắt buộc." });

  const constraintResponse = response();
  const constraint = new Error("duplicate key value violates unique constraint users_username_lower_unique");
  constraint.code = "23505";
  failure(constraintResponse, constraint);
  assert.equal(constraintResponse.statusCode, 409);
  assert.deepEqual(constraintResponse.body, { error: "Bản ghi đang được sử dụng hoặc vi phạm quy tắc dữ liệu." });
});

test("failure hides and logs unexpected server errors", () => {
  const result = response();
  const originalError = console.error;
  let loggedError;
  console.error = (_message, error) => {
    loggedError = error;
  };

  try {
    const internalError = new Error("database password leaked");
    failure(result, internalError);
    assert.equal(result.statusCode, 500);
    assert.deepEqual(result.body, { error: "Đã xảy ra lỗi máy chủ." });
    assert.equal(loggedError, internalError);
  } finally {
    console.error = originalError;
  }
});

test("failure treats malformed JSON as a client error", () => {
  const result = response();
  failure(result, Object.assign(new SyntaxError("Unexpected token"), { type: "entity.parse.failed" }));
  assert.equal(result.statusCode, 400);
  assert.deepEqual(result.body, { error: "Dữ liệu gửi lên không hợp lệ." });
});

test("intId helpers reject non-numeric, non-positive, and unsafe integer IDs", () => {
  assert.equal(intId("42"), 42);
  assert.ok(Number.isNaN(intId("0")));
  assert.ok(Number.isNaN(intId("abc")));
  assert.ok(Number.isNaN(intId("99999999999999999999")));
  assert.equal(optionalIntId(undefined, "Lớp học"), undefined);
  assert.equal(optionalIntId("", "Lớp học"), undefined);
  assert.equal(optionalIntId("7", "Lớp học"), 7);
  assert.throws(() => optionalIntId("abc", "Lớp học"), (error) => error.status === 400);
  assert.throws(() => requireIntId("abc", "Học sinh"), (error) => error.status === 400);
});
