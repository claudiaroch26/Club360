import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Bundle the synthetic CSV files with the admin API routes on Vercel.
  outputFileTracingIncludes: {
    "/api/admin/**": ["./data/*.csv"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
