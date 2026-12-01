import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";
import homi from "./eslint-rules/index.js";

// Lint rules: Next.js, TypeScript and React, plus Homi's own rules (eslint-rules/).
const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "next-env.d.ts",
      ".specify/**",
      ".claude/**",
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  prettier,
  // Homi's rules for app code. Generated shadcn primitives (src/ui/primitives)
  // are wrapped by our components, which pass translated text and direction in.
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    ignores: ["src/ui/primitives/**", "**/*.test.{ts,tsx}"],
    plugins: { homi },
    rules: {
      "homi/no-physical-direction": "error", // FR-010
      // FR-009. "Homi" is the app's name, the same in every language.
      "homi/no-literal-jsx-text": ["error", { allowedText: ["Homi"] }],
    },
  },
];

export default config;
