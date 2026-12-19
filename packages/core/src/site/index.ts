/**
 * The public header and footer, in one place: the site (bookalyze.com) and the app's public
 * pages (terms, privacy, sign-in) draw them from here, so a visitor sees the same links
 * wherever they are. Each link says which of the two it lives on; `siteHref` turns it into a
 * relative link where it is, and a full address from the other one.
 */

export type SiteLink = { label: string; on: "site" | "app"; path: string };

/** A link in a header menu, with a short line saying what's there. */
export type SiteMenuLink = SiteLink & { hint: string };

/** A top navigation item; one with a `menu` opens it (its own page is the menu's last link). */
export type SiteNavItem = SiteLink & { menu?: readonly SiteMenuLink[] };

/**
 * One link per feature page (`/features/<slug>` on the site), in the site's order. The site's
 * test checks these match its feature pages exactly.
 */
export const SITE_FEATURES: readonly SiteMenuLink[] = [
  {
    label: "AI assistants",
    on: "site",
    path: "/features/ai-assistants",
    hint: "Your books inside ChatGPT, Claude and Gemini",
  },
  {
    label: "Invoicing",
    on: "site",
    path: "/features/invoicing",
    hint: "Invoices, quotes and every document, free",
  },
  {
    label: "Invoice templates",
    on: "site",
    path: "/features/invoice-templates",
    hint: "Six built-in designs, or your own",
  },
  {
    label: "Online payments",
    on: "site",
    path: "/features/online-payments",
    hint: "A Pay now button on every invoice",
  },
  {
    label: "Subscriptions",
    on: "site",
    path: "/features/subscriptions",
    hint: "Customers billed and paid automatically",
  },
  {
    label: "Amazon review requests",
    on: "site",
    path: "/features/review-requests",
    hint: "Ask every buyer for a review, automatically",
  },
  {
    label: "Amazon invoices",
    on: "site",
    path: "/features/amazon-invoices",
    hint: "Tax invoices in English and Arabic, in seconds",
  },
  {
    label: "Settlements and payouts",
    on: "site",
    path: "/features/settlements-and-payouts",
    hint: "Every payout posted and matched to your bank",
  },
  {
    label: "Online stores",
    on: "site",
    path: "/features/online-stores",
    hint: "Shopify and WooCommerce orders, in one list",
  },
  {
    label: "Banking and reconciliation",
    on: "site",
    path: "/features/bank-reconciliation",
    hint: "Every account agreeing with its statement",
  },
  {
    label: "Stock and cost of goods sold",
    on: "site",
    path: "/features/stock-and-cost-of-goods",
    hint: "What each sale really cost, freight included",
  },
  {
    label: "Reorder planning",
    on: "site",
    path: "/features/reorder",
    hint: "When to reorder each product, and how many",
  },
  {
    label: "Channel profit",
    on: "site",
    path: "/features/channel-profit",
    hint: "What each marketplace makes after every fee",
  },
  {
    label: "Profit after ads",
    on: "site",
    path: "/features/profit-after-ads",
    hint: "Each product's profit after fees, cost and ads",
  },
  {
    label: "Listing watch",
    on: "site",
    path: "/features/listing-watch",
    hint: "An email when a listing's price or rank changes",
  },
  {
    label: "Bookkeeping",
    on: "site",
    path: "/features/bookkeeping",
    hint: "Real books, without debits and credits",
  },
  {
    label: "Every company you run",
    on: "site",
    path: "/features/multi-company",
    hint: "One login for all of your businesses",
  },
];

/**
 * Where you sell: a page per marketplace (`/marketplaces/<slug>`) and per kind of online store
 * (`/online-stores/<slug>`), in the header's Sales channels menu.
 */
export const SITE_CHANNELS: readonly SiteMenuLink[] = [
  {
    label: "Amazon",
    on: "site",
    path: "/marketplaces/amazon",
    hint: "Settlements posted, payouts matched, FBA stock",
  },
  {
    label: "Walmart",
    on: "site",
    path: "/marketplaces/walmart",
    hint: "Orders, settlements and WFS stock",
  },
  {
    label: "Noon",
    on: "site",
    path: "/marketplaces/noon",
    hint: "Every transaction, each month posted",
  },
  {
    label: "eBay",
    on: "site",
    path: "/marketplaces/ebay",
    hint: "Orders, fees and payouts from every site",
  },
  {
    label: "Shopify",
    on: "site",
    path: "/online-stores/shopify",
    hint: "Your store's orders and refunds, read-only",
  },
  {
    label: "WooCommerce",
    on: "site",
    path: "/online-stores/woocommerce",
    hint: "WordPress store orders, with no plugin",
  },
  {
    label: "Online stores",
    on: "site",
    path: "/online-stores",
    hint: "Your own website as a channel, custom sites too",
  },
];

/** The site's top navigation. */
export const SITE_NAV: readonly SiteNavItem[] = [
  { label: "AI assistants", on: "site", path: "/features/ai-assistants" },
  { label: "Free bookkeeping", on: "site", path: "/free-bookkeeping" },
  { label: "Invoicing", on: "site", path: "/invoicing" },
  { label: "Sales channels", on: "site", path: "/marketplaces", menu: SITE_CHANNELS },
  { label: "Features", on: "site", path: "/features", menu: SITE_FEATURES },
  { label: "Pricing", on: "site", path: "/pricing" },
  // Guides are in the footer and on Help: the free page takes their place up here.
  { label: "Help", on: "site", path: "/help" },
];

export const SIGN_IN: SiteLink = { label: "Sign in", on: "app", path: "/sign-in" };
export const START_FREE: SiteLink = { label: "Start free", on: "app", path: "/sign-up" };
export const TERMS: SiteLink = { label: "Terms of service", on: "app", path: "/terms" };
export const PRIVACY: SiteLink = { label: "Privacy policy", on: "app", path: "/privacy-policy" };
export const CONTACT: SiteLink = { label: "Contact", on: "site", path: "/contact" };

/** The countries the site has a page for, in the footer's order. */
export const SITE_COUNTRIES: readonly { name: string; slug: string }[] = [
  { name: "United States", slug: "united-states" },
  { name: "Canada", slug: "canada" },
  { name: "Mexico", slug: "mexico" },
  { name: "United Arab Emirates", slug: "uae" },
  { name: "Saudi Arabia", slug: "saudi-arabia" },
  { name: "Egypt", slug: "egypt" },
];

export const SITE_FOOTER_COLUMNS: readonly { title: string; links: readonly SiteLink[] }[] = [
  {
    title: "Product",
    links: [
      { label: "AI assistants", on: "site", path: "/features/ai-assistants" },
      { label: "Marketplaces", on: "site", path: "/marketplaces" },
      { label: "Online stores", on: "site", path: "/online-stores" },
      { label: "Shopify", on: "site", path: "/online-stores/shopify" },
      { label: "WooCommerce", on: "site", path: "/online-stores/woocommerce" },
      { label: "Features", on: "site", path: "/features" },
      { label: "Invoicing", on: "site", path: "/invoicing" },
      { label: "Free bookkeeping", on: "site", path: "/free-bookkeeping" },
      { label: "AI invoicing (MCP)", on: "site", path: "/ai-invoicing" },
      { label: "Free invoice generator", on: "site", path: "/tools/invoice-generator" },
      { label: "Review requests", on: "site", path: "/features/review-requests" },
      { label: "Amazon invoices", on: "site", path: "/features/amazon-invoices" },
      { label: "Pricing", on: "site", path: "/pricing" },
      START_FREE,
      SIGN_IN,
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Guides", on: "site", path: "/guides" },
      { label: "Blog", on: "site", path: "/blog" },
      { label: "Bookalyze vs A2X", on: "site", path: "/compare/a2x" },
      { label: "Connect Shopify", on: "site", path: "/guides/connect-shopify" },
      { label: "Connect WooCommerce", on: "site", path: "/guides/connect-woocommerce" },
      {
        label: "Connect ChatGPT, Claude or Gemini",
        on: "site",
        path: "/guides/connect-ai-assistant",
      },
      { label: "Invoice from Claude", on: "site", path: "/guides/invoice-from-claude" },
      { label: "Set up the MCP server", on: "site", path: "/guides/set-up-mcp-server" },
      { label: "API + MCP for developers", on: "site", path: "/developers" },
      { label: "Help & support", on: "site", path: "/help" },
      CONTACT,
    ],
  },
  {
    title: "Sellers in",
    links: SITE_COUNTRIES.map((c) => ({
      label: c.name,
      on: "site" as const,
      path: `/sellers/${c.slug}`,
    })),
  },
  { title: "Company", links: [TERMS, PRIVACY] },
];

/** The company that makes Bookalyze, named (and linked) in the footer's copyright line. */
export const SITE_COMPANY = {
  name: "Teknoffice Technologies Inc.",
  url: "https://www.teknoffice.com",
} as const;

export const SITE_TAGLINE =
  "Accounting built for Amazon, Walmart and Noon sellers, and eBay too, for every company you run. Works inside ChatGPT, Claude and Gemini.";

export const SITE_TRADEMARKS =
  "Amazon, Walmart, Noon, eBay, Shopify, WooCommerce, WordPress and Wise are trademarks of their owners; Bookalyze isn't made or endorsed by them.";

/** A link's address from `here`: relative on its own side, absolute from the other. */
export function siteHref(
  link: SiteLink,
  here: "site" | "app",
  urls: { site: string; app: string },
): string {
  if (link.on === here) return link.path;
  return `${(link.on === "site" ? urls.site : urls.app).replace(/\/$/, "")}${link.path}`;
}
export * from "./assistants";
