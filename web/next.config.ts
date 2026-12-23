import type { NextConfig } from "next";

// Every page is plain static files: agreements are read from the chain in the visitor's browser.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
};

export default nextConfig;
