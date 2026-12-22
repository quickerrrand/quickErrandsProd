// API lint: typescript-eslint recommended (same typescript-eslint major as apps/web via eslint-config-next).
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "coverage/**", "node_modules/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    rules: {
      // Documented warning: legacy `any` remains at provider/webhook boundaries; new code should not add more.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      // Nest DI and TypeORM rely on class-based namespaces/empty decorated classes.
      "@typescript-eslint/no-extraneous-class": "off",
      // `import x = require("cjs-module")` is the typed CommonJS interop form; bare require() stays forbidden.
      "@typescript-eslint/no-require-imports": ["error", { allowAsImport: true }],
    },
  },
  {
    files: ["test/**/*.ts"],
    rules: {
      // Tests stub Nest providers and repositories with partial objects.
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-unsafe-function-type": "off",
    },
  },
);
