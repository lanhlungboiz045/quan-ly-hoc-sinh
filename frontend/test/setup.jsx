import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Màn tải lười có thể mất hơn 1 giây khi máy bận. Giữ thấp hơn testTimeout trong vitest.config.js
// để khi lỗi thật vẫn hiện câu báo của Testing Library.
configure({ asyncUtilTimeout: 4000 });

window.matchMedia = vi.fn().mockImplementation((query) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
}));

window.confirm = vi.fn(() => true);
window.print = vi.fn();

globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
  delete document.body.dataset.printTarget;
  vi.restoreAllMocks();
});
