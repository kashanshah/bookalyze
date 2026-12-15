import { describe, expect, it } from "vitest";
import { POSTS } from "../content/blog";
import { GUIDES } from "../content/guides";
import {
  blogPosting,
  breadcrumbs,
  faqPage,
  guideArticle,
  jsonLdGraph,
  organization,
  REVIEWS_SHOWN,
  softwareApplication,
  website,
} from "./structured-data";

const BASE = "https://bookalyze.com";

describe("structured data", () => {
  it("names the company and links the product and site to it", () => {
    const org = organization(BASE);
    expect(org["@id"]).toBe(`${BASE}/#organization`);
    expect(org.legalName).toBe("Teknoffice Technologies Inc.");
    expect(org.sameAs).toEqual([
      "https://www.g2.com/products/bookalyze/reviews",
      "https://www.saashub.com/bookalyze",
    ]);
    expect(org.parentOrganization).toEqual({
      "@type": "Organization",
      name: "Teknoffice Technologies Inc.",
      url: "https://www.teknoffice.com",
      sameAs: ["https://www.linkedin.com/company/teknoffice/"],
    });
    expect(org.founder).toEqual({
      "@type": "Person",
      name: "Kashan Shah",
      url: "https://www.kashanshah.com",
      sameAs: ["https://www.linkedin.com/in/kashanshah/", "https://github.com/kashanshah"],
    });
    expect(website(BASE).publisher).toEqual({ "@id": `${BASE}/#organization` });
    expect(softwareApplication(BASE).publisher).toEqual({ "@id": `${BASE}/#organization` });
  });

  it("prices the product from the app's plan checklist", () => {
    const offers = softwareApplication(BASE).offers as { name: string; price: string }[];
    expect(offers.map((o) => [o.name, o.price])).toEqual([
      ["Invoicing and books", "0.00"],
      ["Books Pro", "9.00"],
      ["Marketplaces", "19.00"],
      ["Stock and cost of goods", "27.00"],
      ["Review requests", "9.00"],
      ["Invoicing Pro", "9.00"],
      ["Everything", "29.00"],
    ]);
  });

  it("keeps only plain-text answers in the FAQ, and drops an FAQ with none", () => {
    const faq = faqPage([
      { q: "Plain?", a: "Yes." },
      { q: "Markup?", a: { type: "p" } },
    ]);
    expect(faq?.mainEntity).toEqual([
      { "@type": "Question", name: "Plain?", acceptedAnswer: { "@type": "Answer", text: "Yes." } },
    ]);
    expect(faqPage([{ q: "Markup?", a: { type: "p" } }])).toBeUndefined();
  });

  it("starts every breadcrumb trail at Home", () => {
    const items = breadcrumbs([["Guides", "/guides"]], BASE).itemListElement;
    expect(items).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Guides", item: `${BASE}/guides` },
    ]);
  });

  it("describes guides and blog posts at their own address", () => {
    for (const g of GUIDES) {
      expect(guideArticle(g, BASE).url).toBe(`${BASE}/guides/${g.slug}`);
    }
    for (const p of POSTS) {
      expect(blogPosting(p, BASE)).toMatchObject({
        url: `${BASE}/blog/${p.slug}`,
        datePublished: p.date,
        dateModified: p.updated ?? p.date,
      });
    }
  });

  it("joins objects in one graph and can't close the script tag", () => {
    const json = jsonLdGraph(website(BASE), undefined, faqPage([{ q: "</script>", a: "x" }]));
    expect(json).not.toContain("<");
    const parsed = JSON.parse(json);
    expect(parsed["@context"]).toBe("https://schema.org");
    expect(parsed["@graph"]).toHaveLength(2);
  });

  it("adds stars and reviews only when there are published ones, matching what the page shows", () => {
    expect(softwareApplication(BASE)).not.toHaveProperty("aggregateRating");
    const reviews = Array.from({ length: 12 }, (_, i) => ({
      rating: i === 0 ? 3 : 5,
      comment: i === 1 ? null : `Review ${i}`,
      displayName: `Seller ${i}`,
      displayDetail: null,
      publishedAt: "2026-12-01T10:00:00.000Z",
    }));
    const app = softwareApplication(BASE, reviews);
    expect(app.aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: "4.8",
      ratingCount: 12,
      bestRating: 5,
      worstRating: 1,
    });
    const shown = app.review as Record<string, unknown>[];
    expect(shown).toHaveLength(REVIEWS_SHOWN);
    expect(shown[0]).toMatchObject({
      author: { "@type": "Person", name: "Seller 0" },
      datePublished: "2026-12-01",
      reviewBody: "Review 0",
    });
    expect(shown[1]).not.toHaveProperty("reviewBody");
  });
});
