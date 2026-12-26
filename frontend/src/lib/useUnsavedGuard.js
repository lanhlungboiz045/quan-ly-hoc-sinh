import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";

// Các màn đang có thay đổi chưa lưu, để đăng xuất và hết phiên đăng nhập biết mà giữ lại.
const unsavedGuards = new Set();
export const hasUnsavedWork = () => unsavedGuards.size > 0;

/**
 * Một chỗ hỏi duy nhất cho mọi cách rời màn đang có thay đổi chưa lưu: liên kết, nút Quay lại, đóng hoặc tải lại tab.
 * isLeaving({ currentLocation, nextLocation }) phải là hàm cố định (khai báo ngoài component hoặc useCallback).
 * enabled: false thì không chặn nữa dù còn thay đổi, ví dụ khi màn tự chuyển trang vì dữ liệu không còn.
 * asking: địa chỉ đang chờ người dùng đồng ý, hoặc null khi không phải hỏi.
 */
export default function useUnsavedGuard(dirty, isLeaving, enabled = true) {
  // Đọc qua ref cập nhật trong layout effect: <Navigate> tự động chạy ngay sau đó phải thấy giá trị mới nhất.
  const guarded = useRef(false);
  useLayoutEffect(() => {
    guarded.current = dirty && enabled;
    if (!guarded.current) return undefined;
    unsavedGuards.add(guarded);
    return () => unsavedGuards.delete(guarded);
  }, [dirty, enabled]);
  const blocker = useBlocker(useCallback((move) => guarded.current && isLeaving(move), [isLeaving]));

  // Mỗi lần bị chặn chỉ được đi tiếp một lần; gọi lại lần hai thì router báo lỗi.
  const passed = useRef(null);
  const leave = useCallback(() => {
    if (blocker.state !== "blocked" || passed.current === blocker) return;
    passed.current = blocker;
    blocker.proceed();
  }, [blocker]);
  // Hết thay đổi chưa lưu (người dùng bỏ, hoặc lượt lưu đang chạy vừa xong) thì đi tiếp.
  // Không xét enabled: khi guard bị tắt, màn đã tự chuyển trang và lần chặn này không còn hiệu lực.
  useEffect(() => {
    if (!dirty) leave();
  }, [dirty, leave]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    asking: dirty && blocker.state === "blocked" ? blocker.location : null,
    stay: () => blocker.reset?.(),
    leave,
  };
}
