import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Every user-visible text goes through messages/es-AR.json (SF-006). No literal text in JSX.
  {
    files: ['**/*.tsx'],
    rules: {
      'react/jsx-no-literals': ['error', { noStrings: false, allowedStrings: ['·', '/', '—', '-', ':', '(', ')', '%', '•'] }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated worker files copied from maplibre-gl.
    "public/maplibre/**",
  ]),
]);

export default eslintConfig;
