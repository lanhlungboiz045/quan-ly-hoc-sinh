import { useCallback, useEffect, useRef, useState } from "react";

let nextId = 1;

// Hàng đợi thông báo: giữ tối đa 3 cái, tự ẩn sau 4s (lỗi hoặc có nút hành động: 8s) để không che giao diện.
export default function useToastQueue() {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const notify = useCallback((text, kind = "success", action) => {
    const id = nextId++;
    setToasts((current) => [...current.slice(-2), { id, text, kind, action }]);
    const timer = setTimeout(() => dismiss(id), kind === "error" || action ? 8000 : 4000);
    timers.current.set(id, timer);
  }, [dismiss]);

  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
  }, []);

  return { toasts, notify, dismiss };
}
