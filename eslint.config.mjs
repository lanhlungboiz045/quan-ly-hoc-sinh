import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";

// Chỉ bật hai rule cốt lõi của React hooks. Các rule React Compiler mới
// (set-state-in-effect, refs...) không phù hợp với cách tải dữ liệu hiện tại.
export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      ".classroom-db-test-*/**",
      ".workbuddy-ai/**",
      ".claude/**",
      ".superpowers/**",
      ".taste-skill/**",
      "backend/data.sqlite",
    ],
  },
  js.configs.recommended,
  {
    files: ["backend/**/*.js", "shared/**/*.js", "eslint.config.mjs"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
    },
  },
  {
    files: ["frontend/src/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
    },
  },
  {
    files: ["frontend/test/**/*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: { ...globals.node },
    },
  },
];
