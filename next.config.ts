import type { NextConfig } from "next";

// Ứng dụng nội bộ sau đăng nhập: mọi trang tải dữ liệu trực tiếp qua API, không dùng bộ nhớ đệm trang (cacheComponents).
const nextConfig: NextConfig = {
  output: "standalone", // gọn cho Docker
  poweredByHeader: false,
  serverExternalPackages: ["pdfmake", "exceljs"],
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
