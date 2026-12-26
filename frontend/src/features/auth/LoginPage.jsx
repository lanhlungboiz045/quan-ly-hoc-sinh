import { useEffect, useState } from "react";
import { getPreferredTheme, getStoredTheme, setTheme } from "../../lib/theme.js";

// takeFocus: màn này vừa che một trang đang dùng dở nên phải nhận tiêu điểm.
export default function LoginPage({ onLogin, error, takeFocus = false }) {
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
          <p className="login-brand">EduCore</p>
          <h1 id="login-title">Đăng nhập sổ lớp</h1>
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
              autoFocus={takeFocus && !username}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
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
                autoFocus={takeFocus && Boolean(username)}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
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
          Quên mật khẩu? Nhờ quản trị viên đặt lại giúp bạn.
        </footer>
      </section>
    </main>
  );
}
