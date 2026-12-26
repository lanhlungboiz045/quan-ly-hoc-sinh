import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../auth.js";
import { createStore } from "../store.js";
import { createTestDatabase } from "../pg-test-helper.js";

let db;
let server;
let baseUrl;
let cookie;
let store;
let paidClass;
let freeClass;
let otherClass;
let firstEnrollment;

before(async () => {
  db = await createTestDatabase();
  const credentials = await hashPassword("password-test-admin-1");
  await db.query("INSERT INTO users(username, display_name, password_hash, password_salt, role) VALUES ('admin', 'Quản lý', $1, $2, 'ADMIN')", [credentials.hash, credentials.salt]);
  store = createStore(db);

  paidClass = await store.createClass({ name: "Toán 9A", monthlyFeeVnd: 500000 });
  freeClass = await store.createClass({ name: "Câu lạc bộ", monthlyFeeVnd: 0 });
  otherClass = await store.createClass({ name: "Văn 9B", monthlyFeeVnd: 400000 });

  const names = ["Nguyễn Văn An", "Trần Thị Bình", "Lê Hoàng Cường"];
  for (const name of names) {
    const student = await store.createStudent({ full_name: name, contact_phone: "", address: "", notes: "" });
    const enrollment = await store.createEnrollment({ classId: paidClass.id, studentId: student.id, joinedOn: "2026-11-01" });
    if (!firstEnrollment) firstEnrollment = enrollment;
  }
  const outsider = await store.createStudent({ full_name: "Đỗ Minh Khang", contact_phone: "", address: "", notes: "" });
  await store.createEnrollment({ classId: otherClass.id, studentId: outsider.id, joinedOn: "2026-11-01" });

  const freeStudent = await store.createStudent({ full_name: "Vũ Thu Hà", contact_phone: "", address: "", notes: "" });
  await store.createEnrollment({ classId: freeClass.id, studentId: freeStudent.id, joinedOn: "2026-11-01" });

  server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "admin", password: "password-test-admin-1" }) });
  cookie = login.headers.get("set-cookie").split(";")[0];
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
});

function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, { ...options, headers: { "content-type": "application/json", cookie, ...options.headers } });
}

test("tạo hoá đơn tháng theo học phí của lớp và bỏ qua hoá đơn đã có", async () => {
  const first = await request("/api/payments/generate", { method: "POST", body: JSON.stringify({ class_id: paidClass.id, billing_month: "2026-12" }) });
  assert.equal(first.status, 201);
  const created = await first.json();
  assert.equal(created.created, 3);
  assert.equal(created.skipped, 0);
  assert.equal(created.dueAmount, 500000);

  const rows = await (await request(`/api/payments?month=2026-12&classId=${paidClass.id}`)).json();
  assert.equal(rows.length, 3);
  assert.ok(rows.every((row) => row.due_amount_vnd === 500000 && row.status === "UNPAID"));

  const again = await (await request("/api/payments/generate", { method: "POST", body: JSON.stringify({ class_id: paidClass.id, billing_month: "2026-12" }) })).json();
  assert.equal(again.created, 0);
  assert.equal(again.skipped, 3);
  assert.equal((await (await request(`/api/payments?month=2026-12&classId=${paidClass.id}`)).json()).length, 3);
});

test("lọc học phí theo lớp", async () => {
  await request("/api/payments/generate", { method: "POST", body: JSON.stringify({ class_id: otherClass.id, billing_month: "2026-12" }) });
  const otherRows = await (await request(`/api/payments?month=2026-12&classId=${otherClass.id}`)).json();
  assert.equal(otherRows.length, 1);
  assert.equal(otherRows[0].class_name, "Văn 9B");
  assert.ok(otherRows.every((row) => row.class_id === otherClass.id));
});

test("từ chối tạo hoá đơn khi lớp chưa có học phí", async () => {
  const response = await request("/api/payments/generate", { method: "POST", body: JSON.stringify({ class_id: freeClass.id, billing_month: "2026-12" }) });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /học phí/i);
});

test("thu một phần rồi thu đủ cập nhật trạng thái", async () => {
  const rows = await (await request(`/api/payments?month=2026-12&classId=${paidClass.id}`)).json();
  const target = rows.find((row) => row.enrollment_id === firstEnrollment.id);

  const partial = await (await request(`/api/payments/${target.id}`, {
    method: "PATCH",
    body: JSON.stringify({ enrollment_id: target.enrollment_id, billing_month: target.billing_month, due_amount_vnd: target.due_amount_vnd, paid_amount_vnd: 200000, previous_paid_amount_vnd: 0, paid_at: "2026-12-06", note: "Đóng lần 1" }),
  })).json();
  assert.equal(partial.status, "PARTIAL");

  const full = await (await request(`/api/payments/${target.id}`, {
    method: "PATCH",
    body: JSON.stringify({ enrollment_id: target.enrollment_id, billing_month: target.billing_month, due_amount_vnd: target.due_amount_vnd, paid_amount_vnd: 500000, previous_paid_amount_vnd: 200000, paid_at: "2026-12-06", note: "Đóng đủ" }),
  })).json();
  assert.equal(full.status, "PAID");
});

// Hóa đơn mới, còn nợ đủ 500.000; trả về hàm thu tiền và hàm đọc lại từ máy chủ.
async function freshInvoice(name) {
  const student = await store.createStudent({ full_name: name });
  const enrollment = await store.createEnrollment({ classId: paidClass.id, studentId: student.id, joinedOn: "2026-11-01" });
  const invoice = { enrollment_id: enrollment.id, billing_month: "2026-12", due_amount_vnd: 500000 };
  const { id } = await store.savePayment(undefined, { ...invoice, paid_amount_vnd: 0 });
  return {
    id,
    collect: (body) => request(`/api/payments/${id}`, { method: "PATCH", body: JSON.stringify({ ...invoice, paid_at: "2026-12-06", note: "", ...body }) }),
    read: async () => (await (await request(`/api/payments?enrollmentId=${enrollment.id}`)).json())[0],
  };
}

test("thu tiền từ bảng cũ bị từ chối và không làm mất khoản đã ghi", async () => {
  const { collect, read } = await freshInvoice("Thu từ bảng cũ");
  assert.equal((await collect({ paid_amount_vnd: 300000, previous_paid_amount_vnd: 0, note: "Lần 1" })).status, 200);

  const stale = await collect({ paid_amount_vnd: 200000, previous_paid_amount_vnd: 0, note: "Lần 2" });
  assert.equal(stale.status, 409);
  assert.match((await stale.json()).error, /lần bấm trước của bạn đã được ghi.*chưa ghi thêm/);
  const saved = await read();
  assert.equal(saved.paid_amount_vnd, 300000);
  assert.equal(saved.note, "Lần 1");

  assert.equal((await collect({ paid_amount_vnd: 500000, previous_paid_amount_vnd: 300000 })).status, 200);
  assert.equal((await read()).status, "PAID");
});

test("hai lần thu gửi cùng lúc chỉ một lần được ghi", async () => {
  const { collect, read } = await freshInvoice("Thu cùng lúc");
  const responses = await Promise.all([300000, 200000].map((paid_amount_vnd) => collect({ paid_amount_vnd, previous_paid_amount_vnd: 0 })));
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  const winner = await responses.find((response) => response.status === 200).json();
  assert.equal((await read()).paid_amount_vnd, winner.paid_amount_vnd);
});

test("sửa khoản thu phải gửi kèm số đã thu đang thấy", async () => {
  const { collect, read } = await freshInvoice("Thiếu số đang thấy");
  for (const previous_paid_amount_vnd of [undefined, null, "", "abc", -1, 0.5]) {
    const response = await collect({ paid_amount_vnd: 200000, previous_paid_amount_vnd });
    assert.equal(response.status, 400, String(previous_paid_amount_vnd));
    assert.match((await response.json()).error, /tải lại trang/i);
  }
  assert.equal((await read()).paid_amount_vnd, 0);
});

test("thu tiền cho hóa đơn không còn trả 404", async () => {
  const { id, collect } = await freshInvoice("Hóa đơn đã xóa");
  await request(`/api/payments/${id}`, { method: "DELETE" });
  assert.equal((await collect({ paid_amount_vnd: 200000, previous_paid_amount_vnd: 0 })).status, 404);
});

test("từ chối tháng hoặc lớp không hợp lệ", async () => {
  const badMonth = await request("/api/payments/generate", { method: "POST", body: JSON.stringify({ class_id: paidClass.id, billing_month: "12-2026" }) });
  assert.equal(badMonth.status, 400);
  const badClass = await request("/api/payments/generate", { method: "POST", body: JSON.stringify({ class_id: "abc", billing_month: "2026-12" }) });
  assert.equal(badClass.status, 400);
});

test("chỉ tạo hóa đơn cho ghi danh giao với tháng và vẫn tính trọn tháng", async () => {
  const billingClass = await store.createClass({ name: "Lớp kiểm tra thời hạn", monthlyFeeVnd: 500000 });
  const joined = await store.createStudent({ full_name: "Vào giữa tháng" });
  const joinsLater = await store.createStudent({ full_name: "Vào tháng sau" });
  const leftEarlier = await store.createStudent({ full_name: "Nghỉ trước tháng" });
  const joinedLastDay = await store.createStudent({ full_name: "Vào ngày cuối" });

  const joinedEnrollment = await store.createEnrollment({ classId: billingClass.id, studentId: joined.id, joinedOn: "2026-12-15" });
  await store.createEnrollment({ classId: billingClass.id, studentId: joinsLater.id, joinedOn: "2027-01-01" });
  const leftEnrollment = await store.createEnrollment({ classId: billingClass.id, studentId: leftEarlier.id, joinedOn: "2026-10-01" });
  await store.leaveEnrollment(leftEnrollment.id, "2026-11-30");
  const lastDayEnrollment = await store.createEnrollment({ classId: billingClass.id, studentId: joinedLastDay.id, joinedOn: "2026-12-31" });

  const response = await request("/api/payments/generate", {
    method: "POST",
    body: JSON.stringify({ class_id: billingClass.id, billing_month: "2026-12" }),
  });
  const result = await response.json();
  assert.equal(result.created, 2);
  assert.equal(result.dueAmount, 500000);
  const invoices = await store.listPayments({ classId: billingClass.id, month: "2026-12" });
  assert.ok(invoices.some((invoice) => invoice.enrollment_id === joinedEnrollment.id && invoice.due_amount_vnd === 500000));
  assert.ok(invoices.some((invoice) => invoice.enrollment_id === lastDayEnrollment.id && invoice.due_amount_vnd === 500000));
  assert.ok(!invoices.some((invoice) => invoice.enrollment_id === leftEnrollment.id));
});
