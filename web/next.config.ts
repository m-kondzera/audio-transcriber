import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (self-hosting Phase 4).
  output: "standalone",
};

export default nextConfig;
