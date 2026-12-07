import type { NextConfig } from "next";

// A Vercel build without the agent's URL would fall back to 127.0.0.1, so every visitor's browser would call their
// own machine. Stop the build instead. Local builds keep the fallback.
if (process.env.VERCEL && !process.env.NEXT_PUBLIC_AGENT_API_URL) {
  throw new Error("Set NEXT_PUBLIC_AGENT_API_URL to the hosted agent's URL before deploying.");
}

const nextConfig: NextConfig = {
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
  // No framing (the owner's Pause and Revoke can't be clickjacked), no MIME sniffing, no full URLs to other sites.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
