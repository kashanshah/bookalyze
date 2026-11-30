import { resolve } from "node:path";
import { config } from "dotenv";
import type { NextConfig } from "next";

// Next.js reads apps/web/.env.local and apps/web/.env itself. A repo-root .env.local and .env
// (older setups) also work; earlier sources win, so the app's own files come first. On Vercel
// there are no files and this does nothing.
config({ path: resolve(process.cwd(), "../../.env.local"), quiet: true });
config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

/**
 * What printing a document PDF needs on disk (src/server/pdf-render.ts). The Chromium binary is
 * named by its real path in pnpm's store: `apps/web/node_modules/@sparticuz/chromium` is only a
 * symlink, and tracing through it ships `bin/` where the running package never looks
 * ("…/.pnpm/@sparticuz+chromium@…/bin does not exist").
 */
const PDF_FILES = [
  "./public/invoice-fonts/**",
  "../../node_modules/.pnpm/@sparticuz+chromium@*/node_modules/@sparticuz/chromium/bin/**",
];

const nextConfig: NextConfig = {
  transpilePackages: ["@bookalyze/core", "@bookalyze/db"],
  // Headless Chromium for Invoicing PDFs (src/server/pdf-render.ts) stays a plain Node require:
  // the packaged browser is a binary next to the package, not something to bundle.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  poweredByHeader: false,
  // Product analytics (PostHog) through our own domain, so ad blockers don't drop it.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      { source: "/ingest/:path*", destination: "https://us.i.posthog.com/:path*" },
    ];
  },
  // Invoice PDFs read their Arabic font from disk (src/server/pdf-text.ts); ship it with every
  // server function.
  // Anything that can print a document PDF also needs the template fonts and the packaged
  // Chromium (67 MB, so not every function). Printing is reached from far more than the PDF
  // routes: org pages and their server actions (send, issue, Brand preview, order invoices),
  // hosted documents and the customer portal, the invoicing cron, Stripe webhooks, MCP and v1.
  // A route missing here fails only in production ("The PDF printer couldn't start").
  outputFileTracingIncludes: {
    "/**": ["./src/server/fonts/**"],
    ...Object.fromEntries(
      [
        "/o/**",
        "/d/**",
        "/p/**",
        "/api/o/**",
        "/api/cron/**",
        "/api/stripe/**",
        "/api/mcp",
        "/api/mcp/**",
        "/api/v1/**",
      ].map((route) => [route, PDF_FILES]),
    ),
  },
  // The "connect an app" consent screen can't be shown inside another site (clickjacking).
  async headers() {
    return [
      // Template fonts load into sandboxed previews (an opaque origin), which needs CORS.
      {
        source: "/invoice-fonts/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=86400" },
        ],
      },
      {
        source: "/oauth/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
