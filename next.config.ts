import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The chat reads these files at runtime.
  outputFileTracingIncludes: { "/api/chat": ["./src/tax/skills/**/*.md"] },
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
