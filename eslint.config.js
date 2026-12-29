import js from "@eslint/js";
import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

export default ts.config(
  { ignores: ["dist", "web/dist", "web/dist-demo", "coverage", "playwright-report", "test-results"] },
  js.configs.recommended,
  ...ts.configs.strict,
  { files: ["web/**/*.tsx"], plugins: { "react-hooks": hooks }, rules: hooks.configs.recommended.rules },
);
