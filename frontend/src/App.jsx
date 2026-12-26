import { Suspense, lazy, useEffect, useState } from "react";
import { Navigate, Outlet, createHashRouter, useLocation, useNavigate } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "./lib/queries.js";
import { currentUser, login, logout, setUnauthorizedHandler } from "./api.js";
import AppShell from "./components/AppShell.jsx";
import LoginScreen from "./screens/auth/LoginScreen.jsx";
import { toPath, viewFromLocation } from "./lib/hashRoute.js";
import { allowedView, homePath, navFor } from "./lib/nav.js";
import { SessionContext } from "./lib/session.js";
import { ToastContext } from "./lib/toastContext.js";
import useToastQueue from "./lib/useToasts.js";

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
const GradesScreen = lazy(() => import("./screens/grades/GradesScreen.jsx"));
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

// Unmount khi đăng xuất/401: request cũ bị huỷ, cache và mutation cũ không
// thể ghi vào client mới của tài khoản tiếp theo (kể cả response tới muộn).
function SessionQueries({ children }) {
  const [client] = useState(createQueryClient);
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
  const [boot, setBoot] = useState(true);
  const [error, setError] = useState("");
  const { toasts, notify, dismiss } = useToastQueue();
  const navigate = useNavigate();
  const location = useLocation();
  const view = viewFromLocation(location);

  useEffect(() => {
    currentUser()
      .then(({ user: current }) => setUser(current))
      .catch(() => {})
      .finally(() => setBoot(false));
  }, []);

  useEffect(() => {
    if (!user) {
      setUnauthorizedHandler(null);
      return undefined;
    }
    setUnauthorizedHandler(() => {
      setUser(null);
      window.location.hash = "";
      setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    });
    return () => setUnauthorizedHandler(null);
  }, [user]);

  async function signIn(credentials) {
    try {
      const { user: signedIn } = await login(credentials);
      setUser(signedIn);
      setError("");
      navigate(homePath());
    } catch (requestError) {
      setError(requestError.message);
      throw requestError;
    }
  }

  async function signOut() {
    try {
      await logout();
    } catch (requestError) {
      notify(requestError.message, "error");
    }
    setUser(null);
    setError("");
    window.location.hash = "";
  }

  if (boot) return <main className="boot-screen">Đang mở EduCore…</main>;
  if (!user) return <LoginScreen onLogin={signIn} error={error} />;

  const session = { user, notify, onLogout: signOut };

  return (
    <ToastContext.Provider value={{ toasts, notify, dismiss }}>
      <SessionContext.Provider value={session}>
        <SessionQueries key={user.id}>
          <AppShell view={view} nav={navFor(user.role)} onView={(id) => navigate(toPath(id))}>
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
      { path: "grades", element: <Route element={<GradesScreen />} /> },
      { path: "payments", element: <Route element={<PaymentsScreen />} /> },
      { path: "users", element: <Route element={<TeachersScreen />} /> },
      { path: "*", element: <Navigate to={homePath()} replace /> },
    ],
  },
]);
