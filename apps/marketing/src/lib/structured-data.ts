/**
 * Schema.org structured data (JSON-LD) for the public site. Search engines use it for rich results
 * and to know which company and product a page is about; AI assistants read it to answer "what is
 * Bookalyze, what does it cost, who makes it". Everything here comes from the same content the pages
 * show (pricing.ts, FAQs, guides), so the two can't drift apart.
 */

import {
  FREE_INVOICING_INFO,
  PLAN_PART_INFO,
  PLAN_PARTS,
  planSummary,
  ratingSummary,
  SITE_COMPANY,
} from "@bookalyze/core";
import type { SiteReview } from "./reviews";
import { CONTACT_EMAIL, SIGN_UP_URL, SITE_URL } from "./site";

export type JsonLdObject = Record<string, unknown>;

const id = (name: string, base = SITE_URL) => `${base}/#${name}`;

/**
 * Bookalyze's listings on other sites. `sameAs` tells search engines and assistants that these
 * pages describe the same product as this site. Add each new listing once it's live.
 */
export const LISTINGS = [
  "https://www.g2.com/products/bookalyze/reviews",
  "https://www.saashub.com/bookalyze",
] as const;

/** The company that owns Bookalyze, and its pages elsewhere. */
export const PARENT_ORGANIZATION = {
  "@type": "Organization",
  name: SITE_COMPANY.name,
  url: SITE_COMPANY.url,
  sameAs: ["https://www.linkedin.com/company/teknoffice/"],
} as const;

/** Who started Bookalyze, and his pages elsewhere. */
export const FOUNDER = {
  "@type": "Person",
  name: "Kashan Shah",
  url: "https://www.kashanshah.com",
  sameAs: ["https://www.linkedin.com/in/kashanshah/", "https://github.com/kashanshah"],
} as const;

export const DESCRIPTION =
  "Free invoicing and bookkeeping for any business, and accounting for Amazon, Walmart, Noon and eBay sellers: settlements posted to the books, payouts matched to bank deposits, stock and FIFO cost of goods sold, profit per channel and per product after ads, for several companies in several countries.";

/** The company behind the product. On every page, through the root layout. */
export function organization(base = SITE_URL): JsonLdObject {
  return {
    "@type": "Organization",
    "@id": id("organization", base),
    name: "Bookalyze",
    legalName: SITE_COMPANY.name,
    url: base,
    logo: `${base}/apple-touch-icon.png`,
    email: CONTACT_EMAIL,
    address: {
      "@type": "PostalAddress",
      streetAddress: "1219 Quest Circle",
      addressLocality: "Mississauga",
      addressRegion: "ON",
      postalCode: "L5N 8B9",
      addressCountry: "CA",
    },
    sameAs: [...LISTINGS],
    parentOrganization: PARENT_ORGANIZATION,
    founder: FOUNDER,
  };
}

/** The site itself. On every page, through the root layout. */
export function website(base = SITE_URL): JsonLdObject {
  return {
    "@type": "WebSite",
    "@id": id("website", base),
    name: "Bookalyze",
    url: base,
    publisher: { "@id": id("organization", base) },
    inLanguage: "en",
  };
}

const monthly = (name: string, price: string, description: string) => ({
  "@type": "Offer",
  name,
  price,
  priceCurrency: "USD",
  // Google rejects UnitPriceSpecification on software offers, so the billing period is in words.
  description: price !== "0.00" ? `${description} Billed per company per month.` : description,
  url: `${SITE_URL}/pricing`,
});

/** How many reviews the page shows, and so how many go in its structured data. */
export const REVIEWS_SHOWN = 9;

/**
 * The stars and reviews, when there are published ones. Google needs them to be the reviews the
 * page shows (components/customer-reviews.tsx), written on this site, never copied from G2.
 */
function ratings(reviews: readonly SiteReview[]): JsonLdObject {
  const summary = ratingSummary(reviews);
  if (!summary) return {};
  return {
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: summary.average,
      ratingCount: summary.count,
      bestRating: 5,
      worstRating: 1,
    },
    review: reviews.slice(0, REVIEWS_SHOWN).map((r) => ({
      "@type": "Review",
      reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      author: { "@type": "Person", name: r.displayName },
      datePublished: r.publishedAt.slice(0, 10),
      ...(r.comment ? { reviewBody: r.comment } : {}),
    })),
  };
}

/**
 * The product and its prices, from the same table as the pricing page, and its published reviews.
 * Home and Pricing.
 */
export function softwareApplication(
  base = SITE_URL,
  reviews: readonly SiteReview[] = [],
): JsonLdObject {
  return {
    "@type": "SoftwareApplication",
    "@id": id("software", base),
    name: "Bookalyze",
    url: base,
    description: DESCRIPTION,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Accounting software",
    operatingSystem: "Web browser",
    installUrl: SIGN_UP_URL,
    publisher: { "@id": id("organization", base) },
    featureList: [
      "Free invoicing: invoices, tax invoices, quotes, credit notes, receipts and recurring invoices",
      "Free double-entry bookkeeping: transactions, bank statement uploads, reconciliation and reports",
      "Books Pro: Wise bank sync, bank rules, receipts and a team",
      "Amazon, Walmart, Noon and eBay settlements posted to the books",
      "Marketplace payouts matched to bank deposits",
      "Bank reconciliation, sales tax and multi-currency",
      "Stock, purchase orders, landed cost and FIFO cost of goods sold",
      "Profit per channel and per product, after ads",
      "Several companies in several countries, each with its own books and team",
      "Amazon review requests and buyer invoices",
      "Use your books from ChatGPT, Claude or Gemini (MCP)",
    ],
    offers: [
      // The free plan, then each item with what it needs (the least it costs), then everything.
      monthly(FREE_INVOICING_INFO.name, "0.00", FREE_INVOICING_INFO.forWhom),
      ...PLAN_PARTS.map((part) =>
        monthly(
          PLAN_PART_INFO[part].name,
          planSummary([part], "month").total,
          PLAN_PART_INFO[part].forWhom,
        ),
      ),
      monthly(
        "Everything",
        planSummary(PLAN_PARTS, "month").total,
        "Books Pro, Marketplaces, Stock and cost of goods, Review requests and Invoicing Pro.",
      ),
    ],
    ...ratings(reviews),
  };
}

/**
 * A page's questions and answers. Only answers that are plain text go in: an answer written as
 * markup can't be copied word for word, and the structured data must match what the page shows.
 */
export function faqPage(items: readonly { q: string; a: unknown }[]): JsonLdObject | undefined {
  const plain = items.filter((i): i is { q: string; a: string } => typeof i.a === "string");
  if (!plain.length) return undefined;
  return {
    "@type": "FAQPage",
    mainEntity: plain.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  };
}

/** The trail from Home to this page. Each step is `[name, path]`; the last is the page itself. */
export function breadcrumbs(
  steps: readonly (readonly [string, string])[],
  base = SITE_URL,
): JsonLdObject {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [["Home", ""] as const, ...steps].map(([name, path], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: `${base}${path}`,
    })),
  };
}

/** A how-to guide. Guides describe the app as it is, so there's no publish date to give. */
export function guideArticle(
  g: { slug: string; title: string; summary: string },
  base = SITE_URL,
): JsonLdObject {
  const url = `${base}/guides/${g.slug}`;
  return {
    "@type": "TechArticle",
    headline: g.title,
    description: g.summary,
    url,
    mainEntityOfPage: url,
    inLanguage: "en",
    about: { "@id": id("software", base) },
    author: { "@id": id("organization", base) },
    publisher: { "@id": id("organization", base) },
    image: `${base}/opengraph-image.png`,
  };
}

/** A blog post, with its dates. */
export function blogPosting(
  p: { slug: string; title: string; summary: string; date: string; updated?: string },
  base = SITE_URL,
): JsonLdObject {
  const url = `${base}/blog/${p.slug}`;
  return {
    "@type": "BlogPosting",
    headline: p.title,
    description: p.summary,
    datePublished: p.date,
    dateModified: p.updated ?? p.date,
    url,
    mainEntityOfPage: url,
    inLanguage: "en",
    author: { "@id": id("organization", base) },
    publisher: { "@id": id("organization", base) },
    image: `${base}/opengraph-image.png`,
  };
}

/** One `<script type="application/ld+json">` body: objects joined in a graph. */
export function jsonLdGraph(...objects: (JsonLdObject | undefined)[]): string {
  const graph = objects.filter((o): o is JsonLdObject => o !== undefined);
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(
    /</g,
    "\\u003c",
  );
}
