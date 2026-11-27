import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    ".next/**",
    "node_modules/**",
    "src/generated/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
  ]),

  ...nextVitals,

  // Type-aware rules for everything TypeScript.
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // Numbers and booleans are fine in template strings; objects are not.
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true, allowBoolean: true },
      ],
      // Server Actions and event handlers are legitimately passed where a void return is expected.
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      "no-console": "error",
    },
  },

  // Domain code is pure: no I/O, no framework, no server modules. This is what keeps the draw
  // algorithm and the parsers trivially testable.
  {
    files: ["src/domain/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server/*", "@/app/*", "@/components/*", "@/generated/*", "next", "next/*"],
              message: "src/domain must stay free of I/O and framework imports.",
            },
            { group: ["node:*", "react", "react-dom"], message: "src/domain must stay pure." },
          ],
        },
      ],
    },
  },

  // The structured logger is the one place allowed to write to the console.
  {
    files: ["src/server/logger.ts", "scripts/**/*.ts"],
    rules: { "no-console": "off" },
  },

  prettier,
]);
