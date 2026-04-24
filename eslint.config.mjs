import js from "@eslint/js";
import globals from "globals";
import json from "@eslint/json";
import { defineConfig, globalIgnores } from "eslint/config";
import importPlugin from "eslint-plugin-import";

export default defineConfig([
  globalIgnores(["node_modules", "homelab-dashboard-ui", "package-lock.json", "client/package-lock.json", "dist", "data", '.github']),
  {
    files: ["**/*.{js,mjs,cjs}"],
    plugins: {
      js,
      import: importPlugin,
    },
    extends: [
      "js/recommended",
      // Manually add Airbnb rules if needed, or keep as is for partial compatibility
    ],
    rules: {
      // Airbnb base rules (add more as needed)
      "array-bracket-spacing": ["error", "never"],
      "comma-dangle": ["error", "always-multiline"],
      "consistent-return": "error",
      "eqeqeq": ["error", "always"],
      "import/no-extraneous-dependencies": ["error", { devDependencies: true }],
      "import/order": ["error", { "groups": ["builtin", "external", "internal"] }],
      "no-console": "warn",
      "no-underscore-dangle": "off",
      "object-curly-spacing": ["error", "always"],
      "prefer-const": "error",
      "semi": ["error", "always"],
      "space-before-function-paren": ["error", {
        "anonymous": "never",
        "named": "never",
        "asyncArrow": "always",
      }],
      "eol-last": ["error", "always"],
      "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      // ...add more Airbnb rules as needed
    },
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      ecmaVersion: 2022,
      sourceType: "module",
    },
  },
  {
    files: ["tests/**/*.test.js"],
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
    },
  },
  { 
    files: ["**/*.json"],
    plugins: { json },
    language: "json/json",
    extends: ["json/recommended"],
  },
]);
