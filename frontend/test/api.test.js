import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cancelSession,
  clearAttendance,
  listStudents,
  login,
  markCancelNotified,
  reportTrends,
  restoreSession,
  setMakeupSkipped,
  undoCancelNotified,
} from "../src/api.js";
import { request, setUnauthorizedHandler } from "../src/api/http.js";

test("request returns undefined for 204 responses", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(null, { status: 204 });
  assert.equal(await request("/api/test", { method: "DELETE" }), undefined);
  global.fetch = originalFetch;
});

test("request keeps explicit request headers", async () => {
  const originalFetch = global.fetch;
  let options;
  global.fetch = async (_url, receivedOptions) => {
    options = receivedOptions;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  await request("/api/test", { headers: { "x-request-id": "abc" } });
  assert.equal(options.headers["content-type"], "application/json");
  assert.equal(options.headers["x-request-id"], "abc");
  global.fetch = originalFetch;
});

test("listStudents sends encoded query and returns JSON", async () => {
  const originalFetch = global.fetch;
  let requestedUrl;
  global.fetch = async (url) => {
    requestedUrl = url;
    return new Response(JSON.stringify([{ id: 1, full_name: "Nguyễn Minh An" }]), { status: 200 });
  };

  const students = await listStudents("Minh An");
  assert.equal(requestedUrl, "/api/students?q=Minh%20An");
  assert.equal(students[0].full_name, "Nguyễn Minh An");
  await listStudents("", 12);
  assert.equal(requestedUrl, "/api/students?q=&classId=12");

  global.fetch = originalFetch;
});

test("listStudents exposes API errors", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({ error: "Lỗi máy chủ" }), { status: 500 });

  await assert.rejects(() => listStudents(), { message: "Lỗi máy chủ" });
  global.fetch = originalFetch;
});

test("request says in Vietnamese that the server cannot be reached", async () => {
  const originalFetch = global.fetch;
  const cause = new TypeError("Failed to fetch");
  global.fetch = async () => {
    throw cause;
  };

  await assert.rejects(() => request("/api/test"), { message: "Không thể kết nối máy chủ.", cause });
  global.fetch = originalFetch;
});

test("request passes a cancelled fetch through unchanged", async () => {
  const originalFetch = global.fetch;
  const aborted = new DOMException("The operation was aborted.", "AbortError");
  global.fetch = async () => {
    throw aborted;
  };

  await assert.rejects(() => request("/api/test"), (error) => error === aborted);
  global.fetch = originalFetch;
});

test("report trends encodes the selected month", async () => {
  const originalFetch = global.fetch;
  let requestedUrl;
  global.fetch = async (url) => {
    requestedUrl = url;
    return new Response(JSON.stringify({ revenue: [], attendanceByClass: [] }), { status: 200 });
  };
  await reportTrends("2026-12");
  assert.equal(requestedUrl, "/api/reports/trends?month=2026-12");
  global.fetch = originalFetch;
});

test("a 401 response notifies the session handler once", async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  setUnauthorizedHandler(() => {
    calls += 1;
  });
  global.fetch = async () =>
    new Response(JSON.stringify({ error: "Phiên đăng nhập không còn hợp lệ." }), { status: 401 });

  await assert.rejects(() => listStudents(), { message: "Phiên đăng nhập không còn hợp lệ." });
  assert.equal(calls, 1);

  setUnauthorizedHandler(null);
  global.fetch = async () =>
    new Response(JSON.stringify({ error: "Phiên đăng nhập không còn hợp lệ." }), { status: 401 });
  await assert.rejects(() => listStudents());
  assert.equal(calls, 1);
  global.fetch = originalFetch;
});

test("authentication requests send same-origin cookies", async () => {
  const originalFetch = global.fetch;
  let requestOptions;
  global.fetch = async (_url, options) => {
    requestOptions = options;
    return new Response(JSON.stringify({ user: { id: 1 } }), { status: 200 });
  };
  await login({ username: "admin", password: "secret" });
  assert.equal(requestOptions.credentials, "same-origin");
  global.fetch = originalFetch;
});

test("class actions call their protected API endpoints", async () => {
  const { assignClassTeachers, leaveEnrollment } = await import("../src/api.js");
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options) => {
    requests.push([url, options]);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  await assignClassTeachers(12, [3, 5]);
  await leaveEnrollment(27, "2026-12-05");

  assert.deepEqual(requests, [
    [
      "/api/classes/12/teachers",
      {
        credentials: "same-origin",
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teacher_ids: [3, 5] }),
      },
    ],
    [
      "/api/enrollments/27/leave",
      {
        credentials: "same-origin",
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ left_on: "2026-12-05" }),
      },
    ],
  ]);
  global.fetch = originalFetch;
});

test("a rejected request carries the wrong cells the server listed", async () => {
  const originalFetch = global.fetch;
  const cells = [{ student_id: 2, grade_id: null, field: "score", message: "Sai" }];
  global.fetch = async () => new Response(JSON.stringify({ error: "Có 1 ô chưa đúng.", cells }), { status: 400 });
  await assert.rejects(() => request("/api/test"), { message: "Có 1 ô chưa đúng.", status: 400, cells });
  global.fetch = async () => new Response(JSON.stringify({ error: "Sai" }), { status: 400 });
  await assert.rejects(() => request("/api/test"), (error) => !("cells" in error));
  global.fetch = originalFetch;
});

test("class grade calls send the assessment exactly as it was loaded", async () => {
  const { deleteClassAssessment, getClassGrades, saveClassAssessment } = await import("../src/api.js");
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, { method, body }) => {
    requests.push([url, method, body]);
    return new Response("{}", { status: 200 });
  };
  const identity = { title: " Bài  1 & 2+ ", assessed_at: "2026-12-05", max_score: 7.5 };
  await getClassGrades(8);
  await saveClassAssessment(8, { original: identity, assessment: identity, entries: [] });
  await deleteClassAssessment(8, identity, 3);

  assert.deepEqual(requests[0], ["/api/classes/8/grades", undefined, undefined]);
  assert.deepEqual(requests[1], ["/api/classes/8/grades", "PUT", JSON.stringify({ original: identity, assessment: identity, entries: [] })]);
  const url = new URL(requests[2][0], "http://localhost");
  assert.equal(requests[2][1], "DELETE");
  assert.deepEqual([url.pathname, Object.fromEntries(url.searchParams)], ["/api/classes/8/grades", { title: " Bài  1 & 2+ ", assessed_at: "2026-12-05", max_score: "7.5", count: "3" }]);
  global.fetch = originalFetch;
});

test("session actions call the routes of the server", async () => {
  const originalFetch = global.fetch;
  const sent = [];
  global.fetch = async (url, { method, body }) => {
    sent.push([method, url, body && JSON.parse(body)]);
    return new Response(null, { status: 204 });
  };
  await cancelSession(4, true);
  await restoreSession(4);
  await setMakeupSkipped(4, false);
  await markCancelNotified(4);
  await undoCancelNotified(4);
  await clearAttendance(4, 12);
  global.fetch = originalFetch;
  assert.deepEqual(sent, [
    ["POST", "/api/schedules/4/cancel", { makeup_skipped: true }],
    ["DELETE", "/api/schedules/4/cancel", undefined],
    ["PUT", "/api/schedules/4/makeup-skipped", { skipped: false }],
    ["POST", "/api/schedules/4/cancel-notified", undefined],
    ["DELETE", "/api/schedules/4/cancel-notified", undefined],
    ["DELETE", "/api/attendance/session/4?count=12", undefined],
  ]);
});
