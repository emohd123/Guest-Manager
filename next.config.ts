import type { NextConfig } from "next";
import path from "node:path";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();

// Pictures keep their address, so a changed picture needs a new file name.
const picturesInBrowser = "public, max-age=604800, stale-while-revalidate=2592000";
// Vercel keeps a copy near the visitor and refreshes it in the background. Browsers still ask every time.
// Only for pages that look the same for everyone.
const nearVisitor = (seconds: number) => [{ key: "Vercel-CDN-Cache-Control", value: `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 10}` }];

// Rules every browser follows on this site.
const security = [
  // Other websites can't show iTicket inside their own page to trick people into clicking.
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The door scanner uses the camera. Nothing else is needed.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,

  // Pin the workspace root to this project. A stray lockfile in the user's home
  // dir made Next infer the wrong root for output file tracing; this silences
  // that warning and keeps standalone tracing correct.
  outputFileTracingRoot: path.join(__dirname),

  // Keep heavy server-only packages out of the client/edge bundle.
  // @react-pdf/renderer uses Node built-ins (fs, canvas, etc.) that can't run
  // in the browser, so Turbopack must treat them as external.
  serverExternalPackages: [
    "@react-pdf/renderer",
    "canvas",
    "pdfkit",
  ],

  images: {
    // Pictures that organizers upload. The website and the app ask for smaller copies.
    remotePatterns: supabaseUrl ? [new URL(`${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/**`)] : [],
    minimumCacheTTL: 2678400,
  },

  experimental: {
    // Going back to a page visited in the last 30 seconds is instant.
    staleTimes: { dynamic: 30 },
  },

  async headers() {
    return [
      { source: "/:path*", headers: security },
      { source: "/whats-on/:path*", headers: [{ key: "Cache-Control", value: picturesInBrowser }] },
      { source: "/_next/image", headers: [{ key: "Cache-Control", value: picturesInBrowser }] },
      { source: "/", headers: nearVisitor(60) },
      { source: "/search", headers: nearVisitor(60) },
      { source: "/:page(about|contact|cookie-policy|privacy-policy|refund-policy|services|terms-of-service)", headers: nearVisitor(3600) },
      { source: "/services/:slug", headers: nearVisitor(3600) },
    ];
  },

  async redirects() {
    return [
      {
        source: "/events",
        destination: "/",
        permanent: false,
      },
      {
        source: "/pricing",
        destination: "/contact?service=managed-events",
        permanent: false,
      },
      {
        source: "/registration-ticketing",
        destination: "/contact?service=ticketing-services",
        permanent: false,
      },
      {
        source: "/ticket-studio",
        destination: "/contact?service=ticketing-services",
        permanent: false,
      },
      {
        source: "/event-check-in-app",
        destination: "/contact?service=check-in",
        permanent: false,
      },
      {
        source: "/tour",
        destination: "/",
        permanent: false,
      },
      {
        source: "/tour/:path*",
        destination: "/",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
