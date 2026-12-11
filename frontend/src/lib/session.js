import { createContext, useContext } from "react";

// Giá trị dùng chung cho các màn hình nằm trong router (thay vì truyền prop qua từng tầng route).
export const SessionContext = createContext({
  user: null,
  notify: () => {},
  onLogout: () => {},
});

export function useSession() {
  return useContext(SessionContext);
}
