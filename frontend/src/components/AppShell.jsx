import { titles } from "../lib/nav.js";
import { useSession } from "../lib/session.js";
import { useToasts } from "../lib/toastContext.js";

export default function AppShell({ view, nav, onView, children }) {
  const { user, onLogout } = useSession();
  const { toasts, dismiss } = useToasts();
  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">Bỏ qua điều hướng</a>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">S</span>
          <span><strong>Sổ lớp</strong><small>Quản lý dạy thêm</small></span>
        </div>
        <nav aria-label="Điều hướng chính">
          {nav.map(([id, name]) => (
            <button
              key={id}
              aria-current={view === id ? "page" : undefined}
              className={view === id ? "nav-link active" : "nav-link"}
              onClick={() => onView(id)}
            >
              {name}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span>{user.display_name}</span>
          <small>{user.role === "ADMIN" ? "Quản trị viên" : "Giáo viên"}</small>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>{titles[view]}</span>
          <div>
            <span className="account-name">{user.display_name}</span>
            <button type="button" className="plain-button" onClick={onLogout}>Đăng xuất</button>
          </div>
        </header>
        <main id="main-content" className="content-sheet">{children}</main>
      </div>
      <div className="toast-stack">
        {toasts.map((toast) => (
          <div key={toast.id} className={`notice ${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}>
            <span>{toast.text}</span>
            <button type="button" className="dismiss" aria-label="Đóng thông báo" onClick={() => dismiss(toast.id)}>×</button>
          </div>
        ))}
      </div>
    </div>
  );
}
