/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  devIndicators: false,
  allowedDevOrigins: [
    "**.run.app",
    "**.google.com",
    "**.corp.google.com",
    "localhost",
    "127.0.0.1",
  ],
  async rewrites() {
    return [
      { source: "/icons/icon-192.png", destination: "/icon-192" },
      { source: "/icons/icon-512.png", destination: "/icon" },
    ];
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
