import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    // The catalogue (and its byte copy) spelled packed separators as raw U+000B inside template literals (board .126;
    // .135 writes the escape \v again). Kept so a raw separator in a template literal is not an irregular-whitespace error.
    files: ["supabase/functions/job-board/sources.ts", "supabase/functions/layoff-filings/board-sources.ts"],
    rules: { "no-irregular-whitespace": ["error", { skipTemplates: true }] },
  },
);
