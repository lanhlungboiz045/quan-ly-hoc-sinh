import { useState } from "react";

export default function LoginPage({ onLogin, error }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await onLogin({ username, password });
    } catch {
      // App đã giữ thông báo lỗi và hiển thị phía trên form.
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-sheet">
        <div className="brand-mark">S</div>
        <p className="eyebrow">Sổ lớp · Quản lý dạy thêm</p>
        <h1>Đăng nhập</h1>
        <p className="muted">Dùng tài khoản do quản trị viên cấp.</p>
        {error && <p className="notice error" role="alert">{error}</p>}
        <form className="form-grid" onSubmit={submit}>
          <label>
            Tên đăng nhập
            <input required autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          <label>
            Mật khẩu
            <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <button disabled={busy}>{busy ? "Đang kiểm tra…" : "Đăng nhập"}</button>
        </form>
      </section>
    </main>
  );
}
