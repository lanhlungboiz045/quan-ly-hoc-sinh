import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Navigate, Outlet, createHashRouter, useLocation, useNavigate } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "./lib/queries.js";
import { currentUser, login, logout, setUnauthorizedHandler } from "./api.js";
import AppShell from "./components/AppShell.jsx";
import ConfirmDialog from "./components/ConfirmDialog.jsx";
import LoginScreen from "./screens/auth/LoginScreen.jsx";
import { toPath, viewFromLocation } from "./lib/hashRoute.js";
import { allowedView, homePath, navFor } from "./lib/nav.js";
import { SessionContext } from "./lib/session.js";
import { ToastContext } from "./lib/toastContext.js";
import useToastQueue from "./lib/useToasts.js";
import { hasUnsavedWork } from "./lib/useUnsavedGuard.js";

// Mỗi màn là một chunk riêng: mở app chỉ tải đúng phần cần dùng.
const TodayScreen = lazy(() => import("./screens/today/TodayScreen.jsx"));
const OverviewScreen = lazy(() => import("./screens/overview/OverviewScreen.jsx"));
const AttendanceScreen = lazy(() => import("./screens/attendance/AttendanceScreen.jsx"));
const PaymentsScreen = lazy(() => import("./screens/payments/PaymentsScreen.jsx"));
const StudentsScreen = lazy(() => import("./screens/students/StudentsScreen.jsx"));
const ClassesScreen = lazy(() => import("./screens/classes/ClassesScreen.jsx"));
const ClassScreen = lazy(() => import("./screens/classes/ClassScreen.jsx"));
const ClassStudentsTab = lazy(() => import("./features/classes/ClassStudentsTab.jsx"));
const ClassAttendanceTab = lazy(() => import("./features/classes/ClassAttendanceTab.jsx"));
const ClassGradesTab = lazy(() => import("./features/classes/ClassGradesTab.jsx"));
const ClassPaymentsTab = lazy(() => import("./features/classes/ClassPaymentsTab.jsx"));
const ClassScheduleTab = lazy(() => import("./features/classes/ClassScheduleTab.jsx"));
const SchedulesScreen = lazy(() => import("./screens/schedules/SchedulesScreen.jsx"));
const TeachersScreen = lazy(() => import("./screens/teachers/TeachersScreen.jsx"));

function RouteFallback() {
  return (
    <p className="muted" role="status">
      Đang mở trang…
    </p>
  );
}

function Route({ element }) {
  return <Suspense fallback={<RouteFallback />}>{element}</Suspense>;
}

const DRAFT_KEPT = "Nội dung đang nhập vẫn còn, chưa được lưu. Đăng nhập lại bằng đúng tài khoản này để tiếp tục.";

// Unmount khi đăng xuất/401: request cũ bị huỷ, cache và mutation cũ không
// thể ghi vào client mới của tài khoản tiếp theo (kể cả response tới muộn).
// paused: phiên đã hết hạn nhưng trang còn giữ nháp. Hủy các lượt tải dở, đăng nhập lại thì làm mới một lần.
function SessionQueries({ paused, children }) {
  const [client] = useState(createQueryClient);
  const wasPaused = useRef(false);
  useEffect(() => {
    if (paused) void client.cancelQueries();
    else if (wasPaused.current) void client.invalidateQueries();
    wasPaused.current = paused;
  }, [client, paused]);
  useEffect(
    () => () => {
      void client.cancelQueries();
      client.clear();
    },
    [client],
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export default function App() {
  const [user, setUser] = useState(null);
  // Phiên của user đã hết hạn khi còn thay đổi chưa lưu: trang vẫn mounted nhưng ẩn sau màn đăng nhập.
  const [expired, setExpired] = useState(false);
  // null, "asking" (đang hỏi) hoặc "leaving" (đang đăng xuất).
  const [logoutStep, setLogoutStep] = useState(null);
  const [boot, setBoot] = useState(true);
  const [error, setError] = useState("");
  const { toasts, notify: pushToast, dismiss } = useToastQueue();
  const pageRef = useRef(null);
  // Phần tử nhận tiêu điểm gần nhất trong trang. Nút Lưu bị khóa khi đang lưu nên không thể chờ tới lúc hết phiên mới đọc.
  const lastFocused = useRef(null);
  // Như expired nhưng đổi ngay lập tức, để chặn thông báo tới trước lần render kế tiếp.
  const pageHidden = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();
  const view = viewFromLocation(location);

  useEffect(() => {
    currentUser()
      .then(({ user: current }) => setUser(current))
      .catch(() => {})
      .finally(() => setBoot(false));
  }, []);

  // Lỗi của trang đang ẩn đều do hết phiên, màn đăng nhập đã nói rồi.
  const notify = useCallback(
    (text, kind, action) => {
      if (kind !== "error" || !pageHidden.current) pushToast(text, kind, action);
    },
    [pushToast],
  );

  // Layout effect: phải có handler trước khi các màn con gửi yêu cầu đầu tiên trong effect của chúng.
  useLayoutEffect(() => {
    if (!user || expired) {
      setUnauthorizedHandler(null);
      return undefined;
    }
    setUnauthorizedHandler(() => {
      setLogoutStep(null);
      if (hasUnsavedWork()) {
        pageHidden.current = true;
        setExpired(true);
        setError("Phiên đăng nhập đã hết hạn.");
        return;
      }
      setUser(null);
      window.location.hash = "";
      setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    });
    return () => setUnauthorizedHandler(null);
  }, [user, expired]);

  // Bấm Quay lại khi đang hỏi đăng xuất: màn đang mở sẽ tự hỏi, không chồng hai câu hỏi.
  useEffect(() => {
    if (logoutStep !== "asking") return undefined;
    const close = () => setLogoutStep(null);
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, [logoutStep]);

  // Gỡ hẳn trang cũ ngay, để câu hỏi "chưa lưu" của nó không chặn lần chuyển trang kế tiếp.
  function closePage() {
    pageHidden.current = false;
    lastFocused.current = null;
    flushSync(() => {
      setUser(null);
      setExpired(false);
      setLogoutStep(null);
      setError("");
    });
  }

  // Cùng một người đăng nhập lại: hiện trang như cũ và trả tiêu điểm về chỗ đang làm.
  function resumePage(signedIn) {
    pageHidden.current = false;
    flushSync(() => {
      setUser(signedIn);
      setExpired(false);
      setError("");
    });
    const page = pageRef.current;
    const target = lastFocused.current;
    if (page.contains(target)) {
      target.focus();
      if (document.activeElement === target) return;
    }
    // Phần tử cũ không còn: vào hộp thoại đang mở, không có thì vào nội dung.
    (page.querySelector('[role="dialog"]') || page.querySelector("#main-content")).focus();
  }

  async function signIn(credentials) {
    try {
      const { user: signedIn } = await login(credentials);
      if (expired && user.id === signedIn.id) {
        resumePage(signedIn);
        return;
      }
      closePage();
      // Đổi địa chỉ xong mới mở phiên, để người mới không tải nhầm màn của người trước.
      await navigate(homePath(), { flushSync: true });
      setUser(signedIn);
    } catch (requestError) {
      setError(requestError.message);
      throw requestError;
    }
  }

  function requestLogout() {
    if (hasUnsavedWork()) setLogoutStep("asking");
    else void signOut();
  }

  function confirmLogout() {
    setLogoutStep("leaving");
    void signOut();
  }

  async function signOut() {
    // Đã chọn rời đi: phiên có hết hạn đúng lúc này cũng không giữ nháp lại nữa.
    setUnauthorizedHandler(null);
    try {
      await logout();
    } catch (requestError) {
      notify(requestError.message, "error");
    }
    closePage();
    window.location.hash = "";
  }

  if (boot) return <main className="boot-screen">Đang mở EduCore…</main>;

  return (
    <>
      {(!user || expired) && (
        <LoginScreen onLogin={signIn} error={expired ? `${error} ${DRAFT_KEPT}` : error} takeFocus={expired} />
      )}
      {user && (
        <div ref={pageRef} hidden={expired} inert={expired} onFocus={(event) => { lastFocused.current = event.target; }}>
          <ToastContext.Provider value={{ toasts, notify, dismiss }}>
            <SessionContext.Provider value={{ user, notify, onLogout: requestLogout }}>
              <SessionQueries key={user.id} paused={expired}>
                <AppShell view={view} nav={navFor(user.role)} onView={(id) => navigate(toPath(id))} hidden={expired}>
                  <Suspense fallback={<RouteFallback />}>
                    {allowedView(user.role, view) ? (
                      <Outlet />
                    ) : (
                      // Màn người dùng không có quyền: chuyển về trang chủ.
                      <Navigate to={homePath()} replace />
                    )}
                  </Suspense>
                </AppShell>
              </SessionQueries>
            </SessionContext.Provider>
          </ToastContext.Provider>
          {logoutStep && (
            <ConfirmDialog
              title="Bỏ thay đổi chưa lưu?"
              description="Trang này có thay đổi chưa lưu. Đăng xuất sẽ bỏ các thay đổi đó."
              confirmLabel="Bỏ thay đổi"
              busyLabel="Đang đăng xuất…"
              busy={logoutStep === "leaving"}
              onCancel={() => setLogoutStep(null)}
              onConfirm={confirmLogout}
            />
          )}
        </div>
      )}
    </>
  );
}

// Bảng route: mọi màn dùng chung khung AppShell, mỗi màn tải riêng.
export const router = createHashRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Navigate to={homePath()} replace /> },
      { path: "today", element: <Route element={<TodayScreen />} /> },
      { path: "overview", element: <Route element={<OverviewScreen />} /> },
      { path: "students", element: <Route element={<StudentsScreen />} /> },
      { path: "classes", element: <Route element={<ClassesScreen />} /> },
      {
        path: "classes/:classId",
        element: <Route element={<ClassScreen />} />,
        // Mỗi thẻ một route; tên thẻ khai báo ở classTabs trong lib/nav.js.
        children: [
          { index: true, element: <Route element={<ClassStudentsTab />} /> },
          { path: "attendance", element: <Route element={<ClassAttendanceTab />} /> },
          { path: "grades", element: <Route element={<ClassGradesTab />} /> },
          { path: "payments", element: <Route element={<ClassPaymentsTab />} /> },
          { path: "schedule", element: <Route element={<ClassScheduleTab />} /> },
          { path: "*", element: <Navigate to=".." replace /> },
        ],
      },
      { path: "schedules", element: <Route element={<SchedulesScreen />} /> },
      { path: "attendance", element: <Route element={<AttendanceScreen />} /> },
      // Trang Điểm cũ: điểm nay nằm trong thẻ Điểm của từng lớp.
      { path: "grades", element: <Navigate to="/classes" replace /> },
      { path: "payments", element: <Route element={<PaymentsScreen />} /> },
      { path: "users", element: <Route element={<TeachersScreen />} /> },
      { path: "*", element: <Navigate to={homePath()} replace /> },
    ],
  },
]);
