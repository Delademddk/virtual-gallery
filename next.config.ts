import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  // Gallery files in public/ (see scripts/asset-versions.mjs and versioned()
  // in src/lib/assets.ts). With a `?v=<content hash>` the URL changes whenever
  // the file does, so it can be cached for a year. Without one, browsers reuse
  // the file for an hour and revalidate in the background for a day.
  async headers() {
    const folders = "/:folder(images|environments|audio|arts-history)/:path*";
    return [
      {
        source: folders,
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: folders,
        has: [{ type: "query", key: "v" }],
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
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
