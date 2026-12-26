import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // `npm run lint` is its own CI step.
  eslint: { ignoreDuringBuilds: true },
  serverExternalPackages: ["pg"],
  // Read at run time by the PDF export, so tracing cannot see it.
  outputFileTracingIncludes: { "/api/admin/export/*": ["./assets/fonts/*"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  experimental: {
    // Server Actions are used for every mutation that does not need a webhook.
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
