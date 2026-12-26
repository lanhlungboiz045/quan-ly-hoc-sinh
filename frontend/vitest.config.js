import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.jsx"],
    include: ["test/components/**/*.test.jsx"],
    testTimeout: 15_000,
    clearMocks: true,
    restoreMocks: true,
  },
});
