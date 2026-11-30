import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  // CLASSIFIER.md is read with fs at runtime, so the file tracer cannot see it on its own.
  outputFileTracingIncludes: {
    "/api/classify": ["./src/lib/classify/CLASSIFIER.md"],
  },
  cacheComponents: true,
  partialPrefetching: true,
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
