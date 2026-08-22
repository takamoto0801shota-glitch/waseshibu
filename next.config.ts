import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cron 等が /api/push/dispatch/ を叩いても 308 で Authorization が落ちないようにする
  skipTrailingSlashRedirect: true,
  // dev 中の HMR で .next が壊れて moduleId エラーになるのを防ぐ
  webpack: (config, { dev }) => {
    if (dev) {
      config.cache = false;
    }
    return config;
  },
};

export default nextConfig;
