import type { NextConfig } from "next";

// Ứng dụng nội bộ sau đăng nhập: mọi trang tải dữ liệu trực tiếp qua API, không dùng bộ nhớ đệm trang (cacheComponents).
const nextConfig: NextConfig = {
  // Bản gọn chỉ dùng khi đóng gói Docker (NEXT_STANDALONE=1). Máy xưởng Windows chạy "next start" bình thường.
  output: process.env.NEXT_STANDALONE === "1" ? "standalone" : undefined,
  poweredByHeader: false,
  serverExternalPackages: ["pdfmake", "exceljs", "nodemailer", "web-push"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
