import { describe, expect, it } from "vitest";
import { POSTS } from "../content/blog";
import { GUIDES } from "../content/guides";
import { sitemapEntries, sitemapXml } from "./sitemap";

describe("sitemap", () => {
  it("lists every page once, on the site's address", () => {
    const entries = sitemapEntries("https://bookalyze.com");
    const urls = entries.map((e) => e.url);
    expect(urls[0]).toBe("https://bookalyze.com");
    expect(new Set(urls).size).toBe(urls.length);
    for (const g of GUIDES) expect(urls).toContain(`https://bookalyze.com/guides/${g.slug}`);
    for (const p of POSTS) expect(urls).toContain(`https://bookalyze.com/blog/${p.slug}`);
    expect(urls).toContain("https://bookalyze.com/invoicing");
    expect(urls).toContain("https://bookalyze.com/tools/invoice-generator");
  });

  it("is valid sitemap XML with the stylesheet for browsers", () => {
    const xml = sitemapXml([
      { url: "https://bookalyze.com", priority: 1 },
      { url: "https://bookalyze.com/a?b=1&c=2", priority: 0.6 },
    ]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml).toContain('<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<loc>https://bookalyze.com/a?b=1&amp;c=2</loc>");
    expect(xml).toContain("<priority>1.0</priority>");
    expect(xml).toContain("<priority>0.6</priority>");
  });

  it("dates blog posts by their last update, and nothing else", () => {
    const xml = sitemapXml([
      { url: "https://bookalyze.com/blog/a", priority: 0.6, lastModified: "2026-11-02" },
      { url: "https://bookalyze.com/pricing", priority: 0.8 },
    ]);
    expect(xml).toContain(
      "<loc>https://bookalyze.com/blog/a</loc>\n    <lastmod>2026-11-02</lastmod>",
    );
    expect(xml.match(/<lastmod>/g)).toHaveLength(1);
    const entries = sitemapEntries("https://bookalyze.com");
    for (const p of POSTS) {
      const e = entries.find((x) => x.url === `https://bookalyze.com/blog/${p.slug}`);
      expect(e?.lastModified).toBe(p.updated ?? p.date);
    }
    expect(entries.find((x) => x.url.endsWith("/pricing"))?.lastModified).toBeUndefined();
  });
});
