import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { router } from "../../src/App.jsx";
import { request as apiRequest } from "../../src/api/http.js";

// Máy chủ giả đứng sau fetch thật của app, để cả cách xử lý 401 cũng được chạy.
const schedule = { id: 1, class_id: 8, class_name: "Toán 8", starts_at: "2026-12-10T19:00:00", ends_at: "2026-12-10T20:00:00" };
const quiz = { title: "Bài 1", assessed_at: "2026-12-05", max_score: 10 };
const accounts = {
  lan: { id: 2, role: "TEACHER", username: "lan", display_name: "Cô Lan" },
  minh: { id: 3, role: "TEACHER", username: "minh", display_name: "Thầy Minh" },
};
let signedIn;
let locked;
let requests;
let held;

const json = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), { status });

function answer(method, path, body) {
  if (path === "/api/auth/login") {
    const account = accounts[body.username];
    if (!account || locked) return json(401, { error: "Tên đăng nhập hoặc mật khẩu không đúng." });
    signedIn = account;
    return json(200, { user: account });
  }
  if (!signedIn) return json(401, { error: "Phiên đăng nhập không còn hợp lệ." });
  if (path === "/api/auth/me") return json(200, { user: signedIn });
  if (path === "/api/auth/logout") {
    signedIn = null;
    return json(204);
  }
  if (path === "/api/today") return json(200, { date: "2026-12-26", sessions: [], next_session: null, unfinished: [] });
  if (path === "/api/schedules") return json(200, [schedule]);
  if (path === "/api/attendance/session/1") {
    if (method === "PUT") return json(200, { records: body.records });
    return json(200, { schedule, roster: [{ enrollment_id: 101, student_id: 1, full_name: "Nguyễn An", contact_phone: "" }] });
  }
  if (path === "/api/classes/8") {
    return json(200, { id: 8, name: "Toán 8", grade_level: 8, is_active: true, student_count: 1, teachers: [], next_session: null, attendance_session_id: null });
  }
  if (path === "/api/classes/8/grades") {
    if (method === "PUT") return json(200, { saved: 1, deleted: 0 });
    return json(200, {
      assessments: [{ ...quiz, copy: 1 }],
      students: [{ student_id: 1, enrollment_id: 101, full_name: "Nguyễn An", left_on: null, cells: [{ grade_id: 11, score: 5, note: "" }] }],
    });
  }
  throw new Error(`Máy chủ giả chưa có ${method} ${path}`);
}

const sent = (method, path) => requests.filter((item) => item === `${method} ${path}`).length;

beforeEach(() => {
  localStorage.clear();
  signedIn = accounts.lan;
  locked = false;
  requests = [];
  held = null;
  vi.stubGlobal("fetch", async (url, { method = "GET", body } = {}) => {
    requests.push(`${method} ${url}`);
    const wait = held?.[`${method} ${url}`];
    if (wait) await wait;
    return answer(method, url, body && JSON.parse(body));
  });
});

const button = (name) => screen.getByRole("button", { name });
const loginButton = () => screen.findByRole("button", { name: "Đăng nhập" });
const question = () => screen.queryByRole("dialog", { name: "Bỏ thay đổi chưa lưu?" });
const score = () => screen.getByRole("textbox", { name: "Điểm của Nguyễn An" });
const kept = /Nội dung đang nhập vẫn còn, chưa được lưu/;

function closeTab() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

const editor = {
  path: "/classes/8/grades",
  type: async (user) => {
    await user.click(await screen.findByRole("button", { name: /^Sửa bài Bài 1/ }));
    await user.clear(score());
    await user.type(score(), "7,5");
  },
  expectDraft: () => expect(score()).toHaveValue("7,5"),
  saveName: "Lưu",
  savePath: "/api/classes/8/grades",
  savedText: "Đã lưu điểm bài Bài 1.",
};
const attendance = {
  path: "/attendance?session=1",
  type: async (user) => user.click(await screen.findByRole("button", { name: "Vắng" })),
  expectDraft: () => expect(button("Vắng")).toHaveAttribute("aria-pressed", "true"),
  saveName: "Lưu buổi học",
  savePath: "/api/attendance/session/1",
  savedText: "Đã lưu điểm danh buổi học.",
};
const screens = [["score editor", editor], ["attendance sheet", attendance]];

async function open(path) {
  await act(() => router.navigate(path));
  render(<RouterProvider router={router} />);
  return userEvent.setup();
}
async function openDraft(target) {
  const user = await open(target.path);
  await target.type(user);
  return user;
}
async function logIn(user, username) {
  await user.clear(screen.getByLabelText("Tên đăng nhập"));
  await user.type(screen.getByLabelText("Tên đăng nhập"), username);
  await user.type(screen.getByLabelText("Mật khẩu"), "mat-khau-thu");
  await user.click(await loginButton());
}
// Một lượt tải bất kỳ nhận 401. Dùng waitFor thay cho act: màn đăng nhập nhận tiêu điểm khi render,
// mà user-event bọc focus() trong một act khác.
async function expireInBackground() {
  signedIn = null;
  const refused = apiRequest("/api/today").catch(() => {});
  await waitFor(async () => {
    await refused;
    expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeInTheDocument();
  });
}

describe.each(screens)("an expired login with an unsaved %s", (_name, target) => {
  it("hides the draft behind the login screen and gives it back to the same person", async () => {
    const user = await openDraft(target);
    signedIn = null;
    await user.click(button(target.saveName));

    await loginButton();
    expect(screen.getByRole("alert")).toHaveTextContent("Phiên đăng nhập đã hết hạn.");
    expect(screen.getByRole("alert")).toHaveTextContent(kept);
    expect(screen.queryByRole("button", { name: target.saveName })).not.toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(document.querySelector(".app-frame").closest("[inert]")).not.toBeNull();
    expect(closeTab()).toBe(true);
    const address = router.state.location;

    await logIn(user, "lan");
    await waitFor(() => expect(button(target.saveName)).toBeEnabled());
    target.expectDraft();
    expect(router.state.location).toBe(address);
    expect(question()).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());

    await user.click(button(target.saveName));
    expect(await screen.findByText(target.savedText)).toBeInTheDocument();
    expect(sent("PUT", target.savePath)).toBe(2);
    expect(closeTab()).toBe(false);
  });

  it("drops everything of the first person when someone else logs in", async () => {
    const user = await openDraft(target);
    await expireInBackground();
    await loginButton();
    const before = requests.length;
    await logIn(user, "minh");

    expect(await screen.findByText("Thầy Minh")).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe("/today"));
    expect(question()).not.toBeInTheDocument();
    expect(screen.queryByText("Nguyễn An")).not.toBeInTheDocument();
    expect(closeTab()).toBe(false);
    await waitFor(() => expect(sent("GET", "/api/today")).toBe(2));
    // Người mới không gửi yêu cầu nào cho màn của người trước.
    expect(requests.slice(before)).toEqual(["POST /api/auth/login", "GET /api/today"]);

    const loads = sent("GET", target.savePath);
    await act(() => router.navigate(target.path));
    await waitFor(() => expect(sent("GET", target.savePath)).toBe(loads + 1));
    expect(screen.queryByText("Có thay đổi chưa lưu")).not.toBeInTheDocument();
  });

  it("asks before logging out, and stays when cancelled", async () => {
    const user = await openDraft(target);
    await user.click(button("Đăng xuất"));
    expect(question()).toHaveTextContent("Đăng xuất sẽ bỏ các thay đổi đó.");
    await user.click(within(question()).getByRole("button", { name: "Hủy" }));
    expect(question()).not.toBeInTheDocument();
    expect(sent("POST", "/api/auth/logout")).toBe(0);
    target.expectDraft();

    let finish;
    held = { "POST /api/auth/logout": new Promise((resolve) => (finish = resolve)) };
    const warn = vi.spyOn(console, "warn");
    await user.click(button("Đăng xuất"));
    await user.click(within(question()).getByRole("button", { name: "Bỏ thay đổi" }));
    expect(within(question()).getByRole("button", { name: "Đang đăng xuất…" })).toBeDisabled();
    await act(async () => finish());
    await loginButton();
    expect(question()).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(document.querySelector(".app-frame")).toBeNull();
    expect(closeTab()).toBe(false);
    await waitFor(() => expect(router.state.location.pathname).not.toBe(target.path.split("?")[0]));
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("logging in again", () => {
  it("keeps the draft hidden while login fails, then lets the person in", async () => {
    const user = await openDraft(editor);
    await expireInBackground();
    locked = true;
    await logIn(user, "lan");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Tên đăng nhập hoặc mật khẩu không đúng."));
    expect(screen.getByRole("alert")).toHaveTextContent(kept);
    expect(screen.queryByRole("textbox", { name: "Điểm của Nguyễn An" })).not.toBeInTheDocument();
    expect(closeTab()).toBe(true);

    locked = false;
    await user.click(await loginButton());
    await waitFor(() => expect(score()).toHaveValue("7,5"));
  });

  it("puts the focus on the first empty login field and back on the cell afterwards", async () => {
    localStorage.setItem("login-username", "lan");
    const user = await openDraft(editor);
    expect(score()).toHaveFocus();
    await expireInBackground();
    expect(screen.getByLabelText("Mật khẩu")).toHaveFocus();
    await user.keyboard("mat-khau-thu{Enter}");
    await waitFor(() => expect(score()).toHaveFocus());
  });

  it("handles a second expiry like the first", async () => {
    const user = await openDraft(editor);
    for (let round = 0; round < 2; round += 1) {
      await expireInBackground();
      expect(screen.getByRole("alert")).toHaveTextContent(kept);
      await logIn(user, "lan");
      await waitFor(() => expect(score()).toHaveValue("7,5"));
    }
  });

  it("unlocks the save button when the login expires while a save is running", async () => {
    const user = await openDraft(editor);
    let finish;
    held = { "PUT /api/classes/8/grades": new Promise((resolve) => (finish = resolve)) };
    await user.click(button("Lưu"));
    await expireInBackground();
    await loginButton();
    await act(async () => finish());
    await logIn(user, "lan");

    await waitFor(() => expect(button("Lưu")).toBeEnabled());
    expect(score()).toHaveValue("7,5");
    await user.click(button("Lưu"));
    expect(await screen.findByText(editor.savedText)).toBeInTheDocument();
  });

  it("ignores a refusal that belongs to the expired login", async () => {
    const user = await openDraft(editor);
    let finish;
    held = { "GET /api/slow": new Promise((resolve) => (finish = resolve)) };
    const slow = apiRequest("/api/slow").catch(() => {});
    await expireInBackground();
    await logIn(user, "lan");
    await waitFor(() => expect(score()).toHaveValue("7,5"));
    signedIn = null;
    await act(async () => {
      finish();
      await slow;
    });
    expect(score()).toHaveValue("7,5");
    expect(screen.queryByRole("button", { name: "Đăng nhập" })).not.toBeInTheDocument();
  });

  it("closes the logout question when the login expires meanwhile", async () => {
    const user = await openDraft(editor);
    await user.click(button("Đăng xuất"));
    await expireInBackground();
    await logIn(user, "lan");
    await waitFor(() => expect(score()).toHaveValue("7,5"));
    expect(question()).not.toBeInTheDocument();
  });

  it("shows one question when Back is pressed over the logout question", async () => {
    await act(() => router.navigate("/today"));
    const user = await openDraft(editor);
    await user.click(button("Đăng xuất"));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(question()).toHaveTextContent("Rời trang này sẽ bỏ các thay đổi đó."));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("follows the theme chosen on the login screen", async () => {
    const user = await openDraft(editor);
    await expireInBackground();
    await user.click(button("Chuyển sang giao diện tối"));
    await logIn(user, "lan");
    await waitFor(() => expect(button("Chuyển sang giao diện sáng")).toBeInTheDocument());
  });
});

describe("while the draft is hidden", () => {
  it("does not repeat requests or messages, and refreshes once after login", async () => {
    const user = await openDraft(attendance);
    signedIn = null;
    await user.click(button("Lưu buổi học"));
    await loginButton();
    // Lưu lỗi còn kéo theo một lượt làm mới sổ và lịch.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    const settled = requests.length;
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(requests).toHaveLength(settled);
    expect(screen.getAllByText(/Phiên đăng nhập/)).toHaveLength(1);

    await logIn(user, "lan");
    await waitFor(() => expect(sent("GET", "/api/attendance/session/1")).toBeGreaterThan(1));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    attendance.expectDraft();
  });
});

describe("without unsaved work", () => {
  it("logs out without asking", async () => {
    const user = await open(editor.path);
    await screen.findByRole("button", { name: /^Sửa bài Bài 1/ });
    await user.click(button("Đăng xuất"));
    await loginButton();
    expect(sent("POST", "/api/auth/logout")).toBe(1);
  });

  it("an expired login closes the page and starts again from Hôm nay", async () => {
    const user = await open(editor.path);
    await screen.findByRole("button", { name: /^Sửa bài Bài 1/ });
    await expireInBackground();
    expect(screen.getByRole("alert")).toHaveTextContent("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    expect(screen.getByRole("alert")).not.toHaveTextContent(kept);
    expect(document.querySelector(".app-frame")).toBeNull();
    await logIn(user, "lan");
    expect(await screen.findByText("Cô Lan")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/today");
  });
});

it("logs out even when the login has already expired on the server", async () => {
  const user = await openDraft(editor);
  signedIn = null;
  await user.click(button("Đăng xuất"));
  await user.click(within(question()).getByRole("button", { name: "Bỏ thay đổi" }));
  await loginButton();
  expect(document.querySelector(".app-frame")).toBeNull();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
