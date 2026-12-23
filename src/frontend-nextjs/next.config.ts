import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // cacheComponents: true,
  // partialPrefetching: true,
  images: {
    unoptimized: true,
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