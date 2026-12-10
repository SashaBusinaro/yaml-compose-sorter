import typescriptEslint from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import prettierConfig from "eslint-config-prettier";

export default [
  {
    ignores: ["**/dist/**", "**/out/**", "**/out-test/**", "**/.vscode-test/**", "**/coverage/**"]
  },
  {
    files: ["**/*.ts"],
    plugins: {
      "@typescript-eslint": typescriptEslint
    },

    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2022,
      sourceType: "module"
    },

    rules: {
      "@typescript-eslint/naming-convention": [
        "warn",
        {
          selector: "import",
          format: ["camelCase", "PascalCase"]
        }
      ],

      curly: "warn",
      eqeqeq: "warn",
      "no-throw-literal": "warn"
    }
  },
  // Disables stylistic rules that conflict with Prettier; must stay last
  prettierConfig
];
