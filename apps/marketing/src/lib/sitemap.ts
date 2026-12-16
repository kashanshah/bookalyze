import { POSTS } from "../content/blog";
import { COMPARISONS } from "../content/comparisons";
import { COUNTRIES } from "../content/countries";
import { FEATURES } from "../content/features";
import { GUIDES } from "../content/guides";
import { GENERATOR_PAGES } from "../content/invoice-templates";
import { MARKETPLACES } from "../content/marketplaces";
import { WEBSITES } from "../content/websites";
import { SITE_URL } from "./site";

/** `lastModified` (YYYY-MM-DD) only where the page carries a real date: blog posts and the blog index. */
export type SitemapEntry = { url: string; priority: number; lastModified?: string };

/** Every public page, most important first. */
export function sitemapEntries(base = SITE_URL): SitemapEntry[] {
  const postDate = (p: (typeof POSTS)[number]) => p.updated ?? p.date;
  const latestPost = POSTS.map(postDate).sort().at(-1);
  const pages: { path: string; priority: number; lastModified?: string }[] = [
    { path: "", priority: 1 },
    { path: "/invoicing", priority: 0.9 },
    { path: "/ai-invoicing", priority: 0.9 },
    { path: "/free-bookkeeping", priority: 0.9 },
    { path: "/tools/invoice-generator", priority: 0.8 },
    ...GENERATOR_PAGES.map((p) => ({ path: `/tools/invoice-generator/${p.slug}`, priority: 0.7 })),
    { path: "/features", priority: 0.8 },
    ...FEATURES.map((f) => ({ path: `/features/${f.slug}`, priority: 0.7 })),
    { path: "/pricing", priority: 0.8 },
    { path: "/marketplaces", priority: 0.8 },
    ...MARKETPLACES.map((m) => ({ path: `/marketplaces/${m.slug}`, priority: 0.8 })),
    { path: "/online-stores", priority: 0.8 },
    ...WEBSITES.map((w) => ({ path: `/online-stores/${w.slug}`, priority: 0.8 })),
    { path: "/sellers", priority: 0.7 },
    ...COUNTRIES.map((c) => ({ path: `/sellers/${c.slug}`, priority: 0.8 })),
    { path: "/compare", priority: 0.6 },
    ...COMPARISONS.map((c) => ({ path: `/compare/${c.slug}`, priority: 0.7 })),
    { path: "/guides", priority: 0.7 },
    ...GUIDES.map((g) => ({ path: `/guides/${g.slug}`, priority: 0.6 })),
    { path: "/blog", priority: 0.6, lastModified: latestPost },
    ...POSTS.map((p) => ({ path: `/blog/${p.slug}`, priority: 0.6, lastModified: postDate(p) })),
    { path: "/developers", priority: 0.6 },
    { path: "/developers/orders-api", priority: 0.6 },
    { path: "/help", priority: 0.6 },
    { path: "/contact", priority: 0.5 },
  ];
  return pages.map(({ path, ...rest }) => ({ url: `${base}${path}`, ...rest }));
}

const escapeXml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/**
 * The sitemap as XML. Search engines read it as usual; the stylesheet line makes browsers show
 * it as a readable page (public/sitemap.xsl).
 */
export function sitemapXml(entries: SitemapEntry[]): string {
  const urls = entries.map(
    (e) =>
      `  <url>\n    <loc>${escapeXml(e.url)}</loc>\n${e.lastModified ? `    <lastmod>${e.lastModified}</lastmod>\n` : ""}    <changefreq>monthly</changefreq>\n    <priority>${e.priority.toFixed(1)}</priority>\n  </url>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}
