import { defineConfig } from "eslint/config";
import globals from "globals";
import js from "@eslint/js";

export default defineConfig([
	{ ignores: ["node_modules/**"] },
	{
		files: ["**/*.js"],
		languageOptions: {
			ecmaVersion: "latest",
			sourceType: "commonjs",
			globals: { ...globals.node }
		},
		extends: [js.configs.recommended],
		rules: {
			"no-console": "error",
			"prefer-const": "error",
			"no-var": "error",
			eqeqeq: "error"
		}
	},
	{
		files: ["MMM-Markets.js"],
		languageOptions: {
			sourceType: "script",
			globals: { ...globals.browser, Module: "readonly", Log: "readonly", MarketsCore: "readonly" }
		}
	},
	{
		files: ["lib/markets-core.js"],
		languageOptions: {
			sourceType: "script",
			globals: { ...globals.browser, module: "readonly" }
		}
	},
	{
		files: ["**/*.mjs"],
		languageOptions: { ecmaVersion: "latest", sourceType: "module" },
		extends: [js.configs.recommended]
	}
]);
