import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "@react-pdf/renderer", "exceljs", "postgres"],
  poweredByHeader: false,
  // Keep visited/prefetched pages in the browser for 30s so moving between sections is instant; server actions still invalidate it.
  experimental: { staleTimes: { dynamic: 30, static: 30 } },
  outputFileTracingIncludes: { "/**": ["./demo-snapshot/**", "./drizzle/**", "./node_modules/@electric-sql/pglite/dist/**"] },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};
export default config;
