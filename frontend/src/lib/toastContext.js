import { createContext, useContext } from "react";

// Một hàng đợi thông báo duy nhất cho cả app: provider nằm ở gốc, màn hình nào cũng bắn được
// mà không cần truyền `notify` qua prop (route của react-router không cho truyền prop tuỳ ý).
export const ToastContext = createContext({ toasts: [], notify: () => {}, dismiss: () => {} });

export function useToasts() {
  return useContext(ToastContext);
}
