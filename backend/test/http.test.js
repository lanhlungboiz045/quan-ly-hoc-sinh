import assert from "node:assert/strict";
import { test } from "node:test";
import { badRequest, failure } from "../http.js";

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
