import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@solana-agent-payments/shared"],
};

export default nextConfig;
