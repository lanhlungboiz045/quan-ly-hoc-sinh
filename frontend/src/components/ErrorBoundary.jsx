import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Lỗi giao diện:", error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="login-page">
        <section className="login-sheet">
          <div className="brand-mark">!</div>
          <p className="eyebrow">EduCore</p>
          <h1>Giao diện gặp lỗi</h1>
          <p className="muted">Dữ liệu vẫn an toàn. Hãy tải lại trang để tiếp tục; nếu lỗi lặp lại, kiểm tra bảng điều khiển của trình duyệt.</p>
          <p className="notice error" role="alert">{String(this.state.error?.message || this.state.error)}</p>
          <button type="button" onClick={() => window.location.reload()}>Tải lại trang</button>
        </section>
      </main>
    );
  }
}
