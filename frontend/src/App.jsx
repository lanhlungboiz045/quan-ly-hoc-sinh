import { Suspense, lazy, useEffect, useState } from "react";
import { Navigate, Outlet, createHashRouter, useLocation, useNavigate } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "./lib/queries.js";
import { currentUser, login, logout, setUnauthorizedHandler } from "./api.js";
import AppShell from "./components/AppShell.jsx";
import LoginPage from "./features/auth/LoginPage.jsx";
import { toPath, viewFromLocation } from "./lib/hashRoute.js";
import { allowedView, homePath, navFor } from "./lib/nav.js";
import { SessionContext } from "./lib/session.js";
import { ToastContext } from "./lib/toastContext.js";
import useToastQueue from "./lib/useToasts.js";

// Mỗi màn là một chunk riêng: mở app chỉ tải đúng phần cần dùng.
const OverviewRoute = lazy(() => import("./routes/OverviewRoute.jsx"));
const AttendanceSessionPage = lazy(() => import("./features/attendance/AttendanceSessionPage.jsx"));
const PaymentsPage = lazy(() => import("./features/payments/PaymentsPage.jsx"));
const StudentsPage = lazy(() => import("./features/students/StudentsPage.jsx"));
const ClassesPage = lazy(() => import("./features/classes/ClassesPage.jsx"));
const SchedulesPage = lazy(() => import("./features/schedules/SchedulesPage.jsx"));
const GradesPage = lazy(() => import("./features/academic/GradesPage.jsx"));
const TeachersPage = lazy(() => import("./features/teachers/TeachersPage.jsx"));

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
      navigate(homePath(signedIn.role));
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

  if (boot) return <main className="boot-screen">Đang mở sổ lớp…</main>;
  if (!user) return <LoginPage onLogin={signIn} error={error} />;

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
                // Màn người dùng không có quyền: chuyển về trang chủ của vai trò.
                <Navigate to={homePath(user.role)} replace />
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
      { index: true, element: <Navigate to="/overview" replace /> },
      { path: "overview", element: <Route element={<OverviewRoute />} /> },
      { path: "students", element: <Route element={<StudentsPage />} /> },
      { path: "classes", element: <Route element={<ClassesPage />} /> },
      { path: "schedules", element: <Route element={<SchedulesPage />} /> },
      { path: "attendance", element: <Route element={<AttendanceSessionPage />} /> },
      { path: "grades", element: <Route element={<GradesPage />} /> },
      { path: "payments", element: <Route element={<PaymentsPage />} /> },
      { path: "users", element: <Route element={<TeachersPage />} /> },
      { path: "*", element: <Navigate to="/overview" replace /> },
    ],
  },
]);
