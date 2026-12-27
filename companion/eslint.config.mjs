import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import hooks from "eslint-plugin-react-hooks";
import react from "eslint-plugin-react-x";
import security from "eslint-plugin-security";
import globals from "globals";
import ts from "typescript-eslint";

const sources = "packages/*/src/**/*.{ts,tsx,mjs}";

export default defineConfig(
  globalIgnores([
    "**/{node_modules,build,dist,dist-ts,coverage,android,ios,yolo-env}/**",
    "packages/*/src/**/generated/**",
    "packages/web/{public,resources,test-results,playwright-report}/**",
  ]),
  {
    files: [sources, "scripts/**/*.mjs"],
    extends: [js.configs.recommended],
  },
  {
    files: ["packages/{api,helpers}/src/**/*.{ts,mjs}", "scripts/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["packages/*/src/**/*.{ts,tsx}"],
    extends: [ts.configs.recommended],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  {
    files: ["packages/{helpers,web}/src/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["packages/api/src/**/*.{ts,mjs}"],
    extends: [security.configs.recommended],
    rules: {
      "security/detect-object-injection": "off",
      "no-console": "warn",
    },
  },
  {
    files: ["packages/web/src/**/*.{ts,tsx}"],
    plugins: { "react-x": react, "react-hooks": hooks },
    rules: {
      "react-x/no-duplicate-key": "error",
      "react-x/no-missing-key": "error",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    files: ["packages/web/src/**/*.tsx"],
    ignores: ["packages/web/src/ui/**", "**/*.test.tsx"],
    rules: {
      "no-alert": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name=/^(div|span|p|section|article)$/] > JSXAttribute[name.name='onClick']",
          message: "Use Button or Pressable from ui for keyboard-accessible actions.",
        },
        {
          selector: "JSXOpeningElement[name.name=/^(button|input|textarea|select|dialog|form|details|summary|table|a)$/]",
          message: "Use the shared control from ui so keyboard behavior and styling stay consistent.",
        },
      ],
    },
  },
);
