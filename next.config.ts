import type { NextConfig } from "next";

/**
 * Next.js 設定。
 * Vercel 本番でマイク/カメラを使えるようにするため Permissions-Policy を
 * 明示的に同一オリジンへ許可する(既定挙動の差異を回避)。
 */
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Permissions-Policy",
            value: "microphone=(self), camera=(self)",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
