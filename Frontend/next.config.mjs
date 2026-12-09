import withPWA from "next-pwa";
import { readFileSync } from "node:fs";

const offlineAssets = JSON.parse(readFileSync(new URL("./src/lib/provider-offline-assets.json", import.meta.url), "utf8"));
const productUrlRedirects = JSON.parse(readFileSync(new URL("./src/lib/product-url-redirects.json", import.meta.url), "utf8"));

const nextConfig = {
  output: process.env.NEXT_LOCAL_PREVIEW === "1" ? undefined : "standalone",
  distDir: process.env.NEXT_DIST_DIR || ".next",
  transpilePackages: ["lucide-react"],
  skipTrailingSlashRedirect: true,
  async redirects() {
    return Object.entries(productUrlRedirects).map(([source, destination]) => ({ source, destination, permanent: true }));
  },
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  outputFileTracingIncludes: {
    "/api/provider-translation": [
      "./.provider-models/**/*",
      "./node_modules/onnxruntime-node/**/*",
    ],
    "/api/provider-translation-assets/**": [
      "./.provider-models/**/*",
      `./node_modules/onnxruntime-web/dist/${offlineAssets.wasmFactory}`,
      `./node_modules/onnxruntime-web/dist/${offlineAssets.wasmBinary}`,
    ],
  },
  outputFileTracingRoot: import.meta.dirname,
  async headers() {
    const noStore = [
      { key: "Cache-Control", value: "no-store" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ];

    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    ];

    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/driver/:path*", headers: [{
        key: "Permissions-Policy",
        value: "accelerometer=(), camera=(self), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
      }] },
      { source: "/:identity(login|admin-login|admin-mfa|forgot-password|reset-password|onboarding|account-security)", headers: [...noStore, ...securityHeaders] },
      { source: "/invite/accept", headers: [...noStore, ...securityHeaders] },
    ];
  },
  ...(process.env.NODE_ENV === "development" || process.env.NEXT_LOCAL_PREVIEW === "1"
    ? {
        async rewrites() {
          const backend = process.env.KRIYO_LOCAL_BACKEND_URL || "http://127.0.0.1:8002";
          return [
            // DRF's invoice router requires the root trailing slash. Keep it
            // explicit because Next's catch-all rewrite can normalize it away.
            { source: "/api/v1/invoices/", destination: `${backend}/api/v1/invoices/` },
            // Preserve trailing slashes on detail actions such as invoice extraction.
            { source: "/api/v1/invoices/:invoiceId/:action/", destination: `${backend}/api/v1/invoices/:invoiceId/:action/` },
            { source: "/api/v1/:path*", destination: `${backend}/api/v1/:path*` },
          ];
        },
      }
    : {}),
};

export const pwaOptions = {
  dest: 'public',
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === 'development',
  importScripts: ["/clear-legacy-api-cache.js"],
  // The App Router manifest is build metadata and is not served at /_next/app-build-manifest.json.
  buildExcludes: ["app-build-manifest.json", /dynamic-css-manifest\.json$/],
  runtimeCaching: [
    {
      urlPattern: ({ url, sameOrigin }) =>
        sameOrigin &&
        (url.pathname.startsWith("/api/provider-translation-assets/") ||
          ((url.pathname === "/provider-translation-runtime.mjs" ||
            url.pathname === "/provider-translation-onnx.mjs") &&
            url.searchParams.has("pack"))),
      handler: "CacheFirst",
      options: {
        cacheName: offlineAssets.cacheName,
        cacheableResponse: { statuses: [200] },
      },
    },
    {
      urlPattern: ({ url, request }) =>
        /\/api\/v1(?:\/|$)/i.test(url.pathname) ||
        ["Authorization", "X-Workspace", "X-Branch"].some(header => request.headers.has(header)),
      handler: "NetworkOnly",
      options: { fetchOptions: { cache: "no-store" } },
    },
    {
      urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
      handler: "CacheFirst",
      options: {
        cacheName: "google-fonts",
        expiration: { maxEntries: 4, maxAgeSeconds: 365 * 24 * 60 * 60 },
      },
    },
    {
      urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
      handler: "CacheFirst",
      options: {
        cacheName: "google-fonts-static",
        expiration: { maxEntries: 4, maxAgeSeconds: 365 * 24 * 60 * 60 },
      },
    },
    {
      urlPattern: /\.(?:png|jpg|jpeg|svg|webp|ico)$/i,
      handler: "CacheFirst",
      options: {
        cacheName: "images",
        expiration: { maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 },
      },
    },
  ],
};

export default withPWA(pwaOptions)(nextConfig);
