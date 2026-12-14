/**
 * The company's own website as a sales channel. Unlike a marketplace there's no fixed list: a
 * site is known by its address (the channel's `marketplace_id` is its host, e.g. `kazomo.com`),
 * sells in the currency the company chooses, and runs on Shopify, WooCommerce (WordPress) or
 * something built for it. What runs it decides how its orders reach Bookalyze.
 */

export const WEBSITE_PLATFORMS = ["shopify", "woocommerce", "custom"] as const;
export type WebsitePlatform = (typeof WEBSITE_PLATFORMS)[number];

export const isWebsitePlatform = (value: unknown): value is WebsitePlatform =>
  typeof value === "string" && (WEBSITE_PLATFORMS as readonly string[]).includes(value);

export const WEBSITE_PLATFORM_INFO: Record<
  WebsitePlatform,
  {
    label: string;
    /** One line under the choice. */
    hint: string;
    /** How its orders will reach Bookalyze, for the channel's page. */
    orders: string;
  }
> = {
  shopify: {
    label: "Shopify",
    hint: "A store on Shopify, with or without your own domain.",
    orders:
      "You make an app for your own store in Shopify, allowed to read orders only, and paste its keys here. Orders and refunds are then read from Shopify a few times a day.",
  },
  woocommerce: {
    label: "WooCommerce (WordPress)",
    hint: "A WordPress site that sells with the WooCommerce plugin.",
    orders:
      "You make a read-only key in your WordPress admin and paste it here. Orders and refunds are then read from WooCommerce a few times a day. No plugin to install.",
  },
  custom: {
    label: "Custom-built or something else",
    hint: "A site built for you, or a platform not listed here.",
    orders:
      "Your site sends each order to Bookalyze's API with a key you make here, or you upload an orders file. Your developer gets a short guide.",
  },
};

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * A site's host from whatever was typed or pasted ("https://www.Kazomo.com/shop?x=1" →
 * "kazomo.com"), or null when it isn't a public site address. `www.` is dropped so one site
 * can't be added twice; other subdomains (shop.example.com) are kept, since they can be
 * different stores.
 */
export function websiteHost(input: string): string | null {
  const typed = input.trim();
  // An email address or a link with a sign-in in it isn't a site address.
  if (!typed || /[\s@]/.test(typed)) return null;
  let host: string;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    host = url.hostname.toLowerCase();
  } catch {
    return null;
  }
  host = host.replace(/\.$/, "").replace(/^www\./, "");
  if (host.length > 253) return null;
  const labels = host.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null;
  // The last label of a real domain has a letter (this also turns away IP addresses).
  const tld = labels[labels.length - 1] ?? "";
  if (tld.length < 2 || !/[a-z]/.test(tld)) return null;
  return host;
}

/** What runs a site when its address says so (a `myshopify.com` address is a Shopify store). */
export function guessWebsitePlatform(host: string): WebsitePlatform | null {
  return host.endsWith(".myshopify.com") ? "shopify" : null;
}

/** The address to open the site at. */
export const websiteUrl = (host: string) => `https://${host}`;
