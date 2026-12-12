import { useEffect, useState } from "react";
import { getPreferredTheme, getStoredTheme, setTheme } from "../../lib/theme.js";

export default function LoginPage({ onLogin, error }) {
  const [username, setUsername] = useState(() => localStorage.getItem("login-username") || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberUsername, setRememberUsername] = useState(() => Boolean(localStorage.getItem("login-username")));
  const [busy, setBusy] = useState(false);
  const [theme, setThemeState] = useState(() => getStoredTheme() || getPreferredTheme());

  useEffect(() => setTheme(theme), [theme]);

  function toggleTheme() {
    setThemeState((current) => (current === "dark" ? "light" : "dark"));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (rememberUsername) localStorage.setItem("login-username", username.trim());
      else localStorage.removeItem("login-username");
      await onLogin({ username, password });
    } catch {
      // App giữ thông báo lỗi và truyền trạng thái lỗi vào trang đăng nhập.
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <button
        type="button"
        className="theme-toggle login-theme-toggle"
        aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
        aria-pressed={theme === "dark"}
        onClick={toggleTheme}
      >
        {theme === "dark" ? "Sáng" : "Tối"}
      </button>
      <section className="login-sheet" aria-labelledby="login-title">
        <header className="login-header">
          <div className="login-brand" aria-label="EduCore">
            <span className="login-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" role="img">
                <path d="M3 9.5 12 4l9 5.5-9 5.5zM6.5 12v5.5c3.4 2.4 7.6 2.4 11 0V12M21 10v6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span>EduCore</span>
          </div>
          <h1 id="login-title">Đăng nhập hệ thống</h1>
          <p>Cổng quản trị dành cho Quản trị viên và Giáo viên.</p>
        </header>

        {error && (
          <p className="login-error" role="alert">
            <span aria-hidden="true">!</span>
            <span>{error}</span>
          </p>
        )}

        <form className="login-form" onSubmit={submit}>
          <label className="login-field">
            <span>Tên đăng nhập</span>
            <input
              required
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Nhập tên đăng nhập"
            />
          </label>

          <label className="login-field">
            <span>Mật khẩu</span>
            <span className="password-control">
              <input
                required
                type={showPassword ? "text" : "password"}
                aria-label="Mật khẩu"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Nhập mật khẩu"
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? "Ẩn" : "Hiện"}
              </button>
            </span>
          </label>

          <label className="remember-control">
            <input
              type="checkbox"
              checked={rememberUsername}
              onChange={(event) => setRememberUsername(event.target.checked)}
            />
            <span>Ghi nhớ tên đăng nhập</span>
          </label>

          <button className="login-submit" type="submit" disabled={busy}>
            {busy ? "Đang kiểm tra…" : "Đăng nhập"}
          </button>
        </form>

        <footer className="login-footer">
          Nếu quên mật khẩu, vui lòng liên hệ Quản trị viên để đặt lại tài khoản.
        </footer>
      </section>
    </main>
  );
}
