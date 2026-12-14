import { formatDecimal, parseDecimal } from "../money";
import type { AmazonOrder, AmazonOrderItem } from "./orders";
import type { AmazonRefund } from "./refunds";
import { websiteHost } from "./website";

/**
 * WooCommerce (a WordPress site's store), read through its own REST API (`/wp-json/wc/v3`) with
 * a read-only key the owner makes in WooCommerce → Settings → Advanced → REST API. No plugin of
 * ours is installed. This file is the pure part: the key, the store's address, the orders
 * query, and the parsing of orders and refunds into the shapes the Orders screen already keeps
 * (`orders`, `order_items`, `order_refunds`). No buyer details are kept, only the ship-to
 * country and state. Nothing here touches the ledger.
 */

export type WooCredentials = { consumerKey: string; consumerSecret: string };

/** A pasted key pair, trimmed and checked for WooCommerce's own prefixes. Throws in plain words. */
export function parseWooCredentials(input: {
  consumerKey: string;
  consumerSecret: string;
}): WooCredentials {
  const consumerKey = input.consumerKey.trim();
  const consumerSecret = input.consumerSecret.trim();
  if (!/^ck_[0-9a-f]{20,}$/i.test(consumerKey)) {
    throw new Error("The consumer key starts with ck_. Copy it again from WooCommerce.");
  }
  if (!/^cs_[0-9a-f]{20,}$/i.test(consumerSecret)) {
    throw new Error("The consumer secret starts with cs_. Copy it again from WooCommerce.");
  }
  return { consumerKey, consumerSecret };
}

/**
 * Where a store's WordPress answers, from what was typed ("example.com/shop/" →
 * "https://example.com/shop"), or null when it isn't a public https address. WordPress can live
 * in a folder, so the path is kept; anything after it (query, fragment) is dropped.
 */
export function wooStoreUrl(input: string): string | null {
  const typed = input.trim();
  const host = websiteHost(typed);
  if (!host) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return null;
  }
  if (url.port && url.port !== "443") return null;
  // Keep www when it was typed: some sites only answer there.
  const kept = url.hostname.toLowerCase().replace(/\.$/, "");
  const path = url.pathname.replace(/\/+$/, "").replace(/\/wp-(json|admin).*$/i, "");
  return `https://${kept}${path}`;
}

export const WOO_API_PATH = "/wp-json/wc/v3";
/** WooCommerce's largest page. */
export const WOO_ORDERS_PAGE = 100;

/**
 * WooCommerce versions before late 2026 shift a GMT boundary by the store's own time zone and
 * silently leave orders out, so every window starts this much earlier than asked (the widest
 * offset there is, and a little). Reading an order again changes nothing.
 */
export const WOO_WINDOW_MARGIN_MS = 15 * 60 * 60 * 1000;

/**
 * One page of orders from a moment on, oldest first by ID so pages stay put while orders
 * change. The first sync asks by creation date (from the start date chosen); later ones by last
 * change, so paid, completed, cancelled and refunded orders are brought up to date. `after` is
 * the moment wanted: the margin is taken off here.
 */
export function wooOrdersQuery(input: {
  by: "created" | "modified";
  after: string;
  page: number;
}): string {
  const from = new Date(new Date(input.after).getTime() - WOO_WINDOW_MARGIN_MS).toISOString();
  const params = new URLSearchParams({
    [input.by === "created" ? "after" : "modified_after"]: from,
    dates_are_gmt: "true",
    orderby: "id",
    order: "asc",
    per_page: String(WOO_ORDERS_PAGE),
    page: String(input.page),
  });
  return `/orders?${params.toString()}`;
}

/** Every refund of one order, with its lines. */
export const wooRefundsQuery = (orderId: string) =>
  `/orders/${encodeURIComponent(orderId)}/refunds?per_page=100`;

export type WooOrder = {
  order: AmazonOrder;
  items: AmazonOrderItem[];
  /** WooCommerce lists refunds on the order; their dates and lines are read separately. */
  hasRefunds: boolean;
};

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(record) : []);
const text = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const whole = (v: unknown) => {
  const n = Number(text(v));
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/** An amount as exact units (0 when missing or unreadable). */
function units(v: unknown): bigint {
  const s = text(v).trim();
  if (!s) return 0n;
  try {
    return parseDecimal(s);
  } catch {
    return 0n;
  }
}
const amount = (n: bigint) => formatDecimal(n);
const abs = (n: bigint) => (n < 0n ? -n : n);

/** WooCommerce's GMT times come without a zone ("2026-12-01T10:00:00"); as ISO, or null. */
function instant(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const region = (v: unknown, max: number) => {
  const s = text(v).trim().toUpperCase();
  return s && s.length <= max ? s : null;
};

/**
 * WooCommerce's order states in the Orders screen's words. Waiting for payment (pending,
 * on hold) is Pending; paid and not sent yet (processing) is To ship; completed is Shipped. A
 * refunded order stays Shipped with its refunds beside it, so its sale and its refund both
 * show. Custom states from plugins read as To ship. Null: not an order (a checkout in progress).
 */
export function wooOrderStatus(status: string): string | null {
  switch (status.toLowerCase().replace(/^wc-/, "")) {
    case "checkout-draft":
    case "auto-draft":
      return null;
    case "pending":
    case "on-hold":
      return "Pending";
    case "completed":
    case "refunded":
      return "Shipped";
    case "cancelled":
    case "failed":
    case "trash":
      return "Canceled";
    default:
      return "Unshipped";
  }
}

/**
 * What a line is linked to a product by: its SKU, or, for the many stores that never fill SKUs
 * in, "#" and WooCommerce's own product (or variation) number, which never changes.
 */
function lineSku(line: Record<string, unknown>): string | null {
  const sku = text(line.sku).trim();
  if (sku) return sku;
  const id = whole(line.variation_id) || whole(line.product_id);
  return id ? `#${id}` : null;
}

/**
 * Parses one page of GET /orders (a JSON list). An order needs its ID and its date. Line
 * amounts are before tax, as WooCommerce reports them whatever the store's price display; the
 * order's shipping goes on its first line, and its fees (a cash-on-delivery fee, say) are lines
 * of their own with no units.
 */
export function parseWooOrdersPage(json: unknown): WooOrder[] {
  if (!Array.isArray(json)) throw new Error("Unexpected response from WooCommerce.");
  return list(json).flatMap((o): WooOrder[] => {
    const orderId = text(o.id);
    const purchasedAt = instant(o.date_created_gmt) ?? instant(o.date_created);
    const status = wooOrderStatus(text(o.status));
    if (!orderId || !purchasedAt || !status) return [];
    const shipped = status === "Shipped";
    const lines = list(o.line_items);
    const items: AmazonOrderItem[] = lines.map((line, i) => {
      const subtotal = units(line.subtotal);
      const total = units(line.total);
      const quantity = Math.max(0, whole(line.quantity));
      return {
        itemId: text(line.id) || `line-${i + 1}`,
        asin: "",
        sku: lineSku(line),
        title: text(line.name) || null,
        quantityOrdered: quantity,
        quantityShipped: shipped ? quantity : 0,
        itemPrice: amount(subtotal),
        itemTax: amount(units(line.total_tax)),
        shippingPrice: null,
        shippingTax: null,
        promotionDiscount: subtotal > total ? amount(subtotal - total) : null,
      };
    });
    for (const fee of list(o.fee_lines)) {
      items.push({
        itemId: `fee-${text(fee.id) || items.length + 1}`,
        asin: "",
        sku: null,
        title: text(fee.name) || "Fee",
        quantityOrdered: 0,
        quantityShipped: 0,
        itemPrice: amount(units(fee.total)),
        itemTax: amount(units(fee.total_tax)),
        shippingPrice: null,
        shippingTax: null,
        promotionDiscount: null,
      });
    }
    const shipping = units(o.shipping_total);
    const shippingTax = units(o.shipping_tax);
    if (shipping !== 0n || shippingTax !== 0n) {
      const first = items[0];
      if (first) {
        first.shippingPrice = amount(shipping);
        first.shippingTax = amount(shippingTax);
      } else {
        items.push({
          itemId: "shipping",
          asin: "",
          sku: null,
          title: "Shipping",
          quantityOrdered: 0,
          quantityShipped: 0,
          itemPrice: null,
          itemTax: null,
          shippingPrice: amount(shipping),
          shippingTax: amount(shippingTax),
          promotionDiscount: null,
        });
      }
    }
    const ordered = items.reduce((n, i) => n + i.quantityOrdered, 0);
    const to = record(o.shipping);
    const bill = record(o.billing);
    const currency = text(o.currency).toUpperCase();
    return [
      {
        order: {
          orderId,
          marketplaceId: "",
          purchasedAt,
          lastUpdatedAt: instant(o.date_modified_gmt) ?? instant(o.date_modified) ?? purchasedAt,
          status,
          fulfillment: "merchant",
          currency: /^[A-Z]{3}$/.test(currency) ? currency : null,
          total: status === "Pending" && !text(o.total) ? null : amount(units(o.total)),
          itemsShipped: shipped ? ordered : 0,
          itemsUnshipped: shipped || status === "Canceled" ? 0 : ordered,
          shipCountry: region(to.country, 2) ?? region(bill.country, 2),
          shipRegion: region(to.state, 10) ?? region(bill.state, 10),
          isBusiness: false,
          isPrime: false,
          isReplacement: false,
          earliestDelivery: null,
          latestDelivery: null,
        },
        items,
        hasRefunds: list(o.refunds).length > 0,
      },
    ];
  });
}

/**
 * Parses GET /orders/{id}/refunds into refund rows. WooCommerce reports what went back as
 * negatives; here they're positive, like every channel's. A refund with lines gives one row a
 * line (its units and its amount with tax), plus one for whatever else it gave back (shipping,
 * a goodwill amount); one without lines is a single row.
 */
export function parseWooRefunds(
  orderId: string,
  currency: string | null,
  json: unknown,
): AmazonRefund[] {
  if (!Array.isArray(json)) throw new Error("Unexpected response from WooCommerce.");
  return list(json).flatMap((r): AmazonRefund[] => {
    const id = text(r.id);
    const postedAt = instant(r.date_created_gmt) ?? instant(r.date_created);
    if (!id || !postedAt) return [];
    const whole_ = abs(units(r.amount));
    let left = whole_;
    const rows: AmazonRefund[] = [];
    for (const line of list(r.line_items)) {
      const given = abs(units(line.total)) + abs(units(line.total_tax));
      const quantity = Math.abs(whole(line.quantity));
      if (given === 0n && quantity === 0) continue;
      // Never more than the refund itself, whatever the lines say.
      const part = given > left ? left : given;
      left -= part;
      rows.push({
        orderId,
        adjustmentId: `${id}-${text(line.id) || rows.length + 1}`,
        postedAt,
        sku: lineSku(line),
        quantity,
        amount: amount(part),
        currency,
      });
    }
    if (left > 0n || !rows.length) {
      rows.push({
        orderId,
        adjustmentId: id,
        postedAt,
        sku: null,
        quantity: 0,
        amount: amount(left),
        currency,
      });
    }
    return rows;
  });
}

/** WooCommerce's own words for what went wrong ({ code, message }), or null. */
export function wooErrorDetail(json: unknown): { code: string; message: string } | null {
  const body = record(json);
  const code = text(body.code);
  const message = text(body.message)
    .replace(/<[^>]*>/g, "")
    .trim();
  return code || message ? { code, message } : null;
}
