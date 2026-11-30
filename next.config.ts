import type { NextConfig } from "next";

// A client-side route change keeps the starting document's CSP. The landing
// and lesson must therefore permit authentication when users navigate to login.
const authScriptSources = "https://accounts.google.com https://apis.google.com";
const authConnectSources = "https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://accounts.google.com";
const authFrameSources = "https://accounts.google.com https://*.firebaseapp.com";

const appPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${process.env.NODE_ENV === "development" ? "'unsafe-eval' " : ""}${authScriptSources}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  `connect-src 'self' ${authConnectSources}`,
  `frame-src 'self' ${authFrameSources}`,
  "worker-src 'self' blob:",
].join("; ");

const publicDemoCsp = [
  "default-src 'self'", "base-uri 'self'", "object-src 'none'", "form-action 'self'", "frame-ancestors 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${process.env.NODE_ENV === "development" ? "'unsafe-eval' " : ""}${authScriptSources}`,
  "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "img-src 'self' data: blob:",
  "media-src 'self' https://*.public.blob.vercel-storage.com", `connect-src 'self' ${authConnectSources} ${process.env.NODE_ENV === "development" ? "ws:" : ""}`,
  `frame-src 'self' ${authFrameSources}`, "worker-src 'self' blob:",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  productionBrowserSourceMaps: false, // Segurança: Oculta código fonte em produção
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        {
          key: 'X-DNS-Prefetch-Control',
          value: 'on'
        },
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=63072000; includeSubDomains; preload'
        },
        {
          key: 'X-Frame-Options',
          value: 'SAMEORIGIN'
        },
        {
          key: 'Cross-Origin-Opener-Policy',
          value: 'same-origin-allow-popups'
        },
        {
          key: 'X-Content-Type-Options',
          value: 'nosniff' // Proteção contra MIME Sniffing
        },
        {
          key: 'Referrer-Policy',
          value: 'strict-origin-when-cross-origin'
        },
        {
          key: 'Content-Security-Policy',
          value: `${appPolicy}; upgrade-insecure-requests`
        },
        {
          key: 'Permissions-Policy',
          value: 'camera=(), geolocation=(), microphone=(), payment=(), usb=()'
        }
      ]
    },
    // WebKit upgrades HTTP assets on localhost too. Keep the local dev server usable over HTTP.
    ...(process.env.NODE_ENV === "development" ? [{
      source: "/:path*",
      has: [{ type: "host" as const, value: "(?:localhost|127\\.0\\.0\\.1)" }],
      headers: [{ key: "Content-Security-Policy", value: appPolicy }],
    }] : []),
    ...["/", "/first-day"].map(source => ({ source, headers: [{ key: "Content-Security-Policy", value: publicDemoCsp }] })),
  ]
};

export default nextConfig;
