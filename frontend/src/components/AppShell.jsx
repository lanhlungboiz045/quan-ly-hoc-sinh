import { navView, titles } from "../lib/nav.js";
import { useSession } from "../lib/session.js";
import { useToasts } from "../lib/toastContext.js";
import { useEffect, useRef, useState } from "react";
import { schoolYear } from "../lib/clock.js";
import { applyTheme, getPreferredTheme, getStoredTheme, setTheme } from "../lib/theme.js";

function ThemeToggle() {
  const [theme, setThemeState] = useState(() => getStoredTheme() || getPreferredTheme());

  useEffect(() => applyTheme(theme), [theme]);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    setThemeState(nextTheme);
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
      aria-pressed={theme === "dark"}
      onClick={toggleTheme}
    >
      <ThemeIcon dark={theme === "dark"} />
    </button>
  );
}

// hidden: khung đang nằm ẩn sau màn đăng nhập.
export default function AppShell({ view, nav, onView, hidden = false, children }) {
  const { user, onLogout } = useSession();
  const { toasts, dismiss } = useToasts();
  const isOverview = view === "overview";
  const roleName = user.role === "ADMIN" ? "Quản trị viên" : "Giáo viên";
  const displayName = user.display_name?.trim();
  const accountName = displayName && displayName.toLocaleLowerCase("vi") !== roleName.toLocaleLowerCase("vi")
    ? displayName
    : user.username?.trim() || "Tài khoản";

  const navRef = useRef(null);
  const mainRef = useRef(null);

  // Trên màn hẹp thanh mục cuộn ngang: đưa mục đang mở vào tầm nhìn.
  useEffect(() => {
    navRef.current?.querySelector(".active")?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [view]);

  // Router dùng hash nên "#main-content" sẽ bị hiểu là đổi trang: chỉ chuyển tiêu điểm.
  function skipToContent(event) {
    event.preventDefault();
    mainRef.current.focus();
  }

  return (
    <div className={`app-frame edu-shell${isOverview ? " overview-shell" : ""}`}>
      <a className="skip-link" href="#main-content" onClick={skipToContent}>Bỏ qua điều hướng</a>
      <aside className="sidebar">
        <div className="brand">
          <strong>EduCore</strong>
          <small>Sổ lớp học thêm</small>
          <p>Năm học <span>{schoolYear()}</span></p>
        </div>
        <nav ref={navRef} aria-label="Điều hướng chính">
          {nav.map(([id, name]) => (
            <button
              key={id}
              aria-current={navView(view) === id ? "page" : undefined}
              className={navView(view) === id ? "nav-link active" : "nav-link"}
              onClick={() => onView(id)}
            >
              <NavIcon name={id} />
              {name}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div>
            <span>{accountName}</span>
            <small>{roleName}</small>
          </div>
          <button type="button" className="overview-logout" aria-label="Đăng xuất" onClick={onLogout}>
            <NavIcon name="logout" />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <h1>{titles[view]}</h1>
          <div className="overview-topbar-meta">
            {/* Trang Hôm nay tự hiện ngày của máy chủ: không để ngày của trình duyệt nói khác. */}
            {view !== "today" && (
              <time dateTime={new Date().toISOString()}>
                {new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}
              </time>
            )}
            {/* Gắn lại khi khung hiện ra để theo giao diện vừa chọn ở màn đăng nhập. */}
            {!hidden && <ThemeToggle />}
          </div>
        </header>
        <main ref={mainRef} id="main-content" tabIndex={-1} className="content-sheet">{children}</main>
      </div>
      <div className="toast-stack">
        {toasts.map((toast) => (
          <div key={toast.id} className={`notice ${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}>
            <span>{toast.text}</span>
            {toast.action && (
              <button
                type="button"
                className="plain-button toast-action"
                onClick={(event) => {
                  // Bỏ qua cú thứ hai của bấm đúp, kể cả khi toast khác vừa trượt vào đúng chỗ.
                  if (event.detail > 1) return;
                  dismiss(toast.id);
                  toast.action.onClick();
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button type="button" className="dismiss" aria-label="Đóng thông báo" onClick={() => dismiss(toast.id)}>×</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ThemeIcon({ dark }) {
  return dark ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 15.2A8.5 8.5 0 0 1 8.8 4a8.5 8.5 0 1 0 11.2 11.2Z" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
    </svg>
  );
}

function NavIcon({ name }) {
  const paths = {
    today: <><path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 7.5V12l3 2" /></>,
    overview: <><path d="M4 13h6V4H4zM14 20h6v-9h-6zM14 8h6V4h-6zM4 20h6v-3H4z" /></>,
    students: <><path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM17 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3.5 19c.3-3 2.1-4.5 5.5-4.5s5.2 1.5 5.5 4.5ZM15 14.8c3.5-.6 5.3.8 5.5 3.7h-4" /></>,
    classes: <><path d="M3.5 20V7.5L12 4l8.5 3.5V20M8 10h2M14 10h2M8 14h2M14 14h2M10.5 20v-3.5h3V20" /></>,
    schedules: <><path d="M5 4v3M19 4v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1ZM8 12h3M8 16h3M14 12h2" /></>,
    payments: <><path d="M4 6.5h16v13H4zM4 10h16M8 15h3M7 4h10M15.5 15.5h.01" /></>,
    users: <><path d="M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM5 20c.4-3.6 2.7-5.5 7-5.5s6.6 1.9 7 5.5ZM18 5.5a3 3 0 0 1 0 5.8" /></>,
    logout: <><path d="M10 5H5v14h5M14 8l4 4-4 4M8 12h10" /></>,
  };
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name] || paths.overview}
    </svg>
  );
}
