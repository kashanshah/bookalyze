import type { NextConfig } from "next";

// The legal pages live once, in the app (app.bookalyze.com/privacy-policy is the address given to
// the marketplaces); the public site sends its own addresses there.
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.bookalyze.com";

/**
 * The previous owner of bookalyze.com ran a spam shop on addresses like `/?v=68713237329`: one
 * letter, then a long number. Google still crawls tens of thousands of them, and since our home
 * page ignores the query they'd each get a 200 and stay indexed. They go to /api/gone (410).
 * Real query strings (utm_*, gclid, ?q=) never look like this.
 */
const spamQueryRewrites = "abcdefghijklmnopqrstuvwxyz".split("").map((key) => ({
  source: "/",
  has: [{ type: "query" as const, key, value: "\\d{8,}" }],
  destination: "/api/gone",
}));

const nextConfig: NextConfig = {
  // The header and footer links come from @bookalyze/core, shared with the app's public pages.
  transpilePackages: ["@bookalyze/core"],
  poweredByHeader: false,
  // Analytics (PostHog) through our own domain, so ad blockers don't drop it.
  skipTrailingSlashRedirect: true,
  // Each guide and feature page as Markdown at its own address plus ".md" (for AI assistants).
  async rewrites() {
    return {
      // Before pages: "/" is a page, so a normal rewrite would never be reached for it.
      beforeFiles: spamQueryRewrites,
      afterFiles: [
        {
          source: "/ingest/static/:path*",
          destination: "https://us-assets.i.posthog.com/static/:path*",
        },
        { source: "/ingest/:path*", destination: "https://us.i.posthog.com/:path*" },
        { source: "/guides/:slug.md", destination: "/guides-md/:slug" },
        { source: "/features/:slug.md", destination: "/features-md/:slug" },
        { source: "/compare/:slug.md", destination: "/compare-md/:slug" },
      ],
      fallback: [],
    };
  },
  async redirects() {
    return [
      { source: "/privacy", destination: `${APP_URL}/privacy-policy`, permanent: false },
      { source: "/privacy-policy", destination: `${APP_URL}/privacy-policy`, permanent: false },
      { source: "/terms", destination: `${APP_URL}/terms`, permanent: false },
      { source: "/sign-in", destination: `${APP_URL}/sign-in`, permanent: false },
      { source: "/sign-up", destination: `${APP_URL}/sign-up`, permanent: false },
    ];
  },
};

export default nextConfig;
