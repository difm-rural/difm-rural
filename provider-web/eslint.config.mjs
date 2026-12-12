import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  {
    // Every <img> here shows user content: Supabase photo and avatar URLs (some
    // signed and short-lived), local blob previews of photos being picked, and map
    // tiles. next/image would route private photos through Vercel's optimiser and
    // needs remotePatterns for each host, so plain <img> is deliberate.
    // thumb-img.tsx is skipped: it must stay identical to public-web's copy, which
    // carries its own eslint-disable comment for this rule.
    ignores: ["src/components/thumb-img.tsx"],
    rules: { "@next/next/no-img-element": "off" },
  },
]);
