import type { NextConfig } from "next";

const config: NextConfig = {
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined, // set by the Dockerfile
  serverExternalPackages: ["sharp", "postgres"],
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "60mb" }, proxyClientMaxBodySize: "60mb" },
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};
export default config;
