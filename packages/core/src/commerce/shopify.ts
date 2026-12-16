import { formatDecimal, parseDecimal } from "../money";
import type { LedgerEvent } from "./inventory-ledger";
import type { AmazonOrder, AmazonOrderItem } from "./orders";
import type { AmazonRefund } from "./refunds";

/**
 * Shopify, read through the store's Admin GraphQL API with the credentials of an app the owner
 * made for their own store: the client ID and secret of an app from Shopify's Dev Dashboard
 * (exchanged for a 24-hour token: the client credentials grant), or the Admin API access token
 * of an older custom app made in the Shopify admin (those can't be made since 2026 but keep
 * working). This file is the pure part: the credentials, the queries, and the parsing of orders
 * and refunds into the shapes the Orders screen already keeps. No buyer details are kept, only
 * the ship-to country and province. Nothing here touches the ledger.
 */

/** The Admin API version asked for (stable until late 2027; move it forward once a year). */
export const SHOPIFY_API_VERSION = "2026-10";

export type ShopifyCredentials =
  | { shop: string; kind: "client"; clientId: string; clientSecret: string }
  | { shop: string; kind: "token"; accessToken: string };

/**
 * A store's own Shopify address from whatever was typed: "my-store", "my-store.myshopify.com",
 * "https://my-store.myshopify.com/admin" or "admin.shopify.com/store/my-store" all give
 * "my-store.myshopify.com". Null when it isn't one (a custom domain doesn't say which store).
 */
export function shopifyShop(input: string): string | null {
  const typed = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "");
  const admin = typed.match(/^admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/);
  const handle = admin?.[1] ?? typed.split(/[/?#]/)[0]?.replace(/\.myshopify\.com$/, "") ?? "";
  return /^[a-z0-9][a-z0-9-]{0,59}$/.test(handle) ? `${handle}.myshopify.com` : null;
}

/** Pasted credentials, trimmed and checked. Throws in plain words. */
export function parseShopifyCredentials(input: {
  shop: string;
  clientId?: string;
  clientSecret?: string;
  accessToken?: string;
}): ShopifyCredentials {
  const shop = shopifyShop(input.shop);
  if (!shop) {
    throw new Error(
      "Enter the store's Shopify address, like your-store.myshopify.com (Shopify admin → Settings → Domains).",
    );
  }
  const accessToken = input.accessToken?.trim() ?? "";
  if (accessToken) {
    if (!/^shp[a-z]{2}_[0-9a-f]{20,}$/i.test(accessToken)) {
      throw new Error("An Admin API access token starts with shpat_. Copy it again from Shopify.");
    }
    return { shop, kind: "token", accessToken };
  }
  const clientId = input.clientId?.trim() ?? "";
  const clientSecret = input.clientSecret?.trim() ?? "";
  if (!/^[0-9a-f]{20,}$/i.test(clientId)) {
    throw new Error("Copy the Client ID from your app's Settings in Shopify's Dev Dashboard.");
  }
  if (clientSecret.length < 20 || /\s/.test(clientSecret)) {
    throw new Error("Copy the Client secret from your app's Settings in Shopify's Dev Dashboard.");
  }
  return { shop, kind: "client", clientId, clientSecret };
}

export const shopifyTokenUrl = (shop: string) => `https://${shop}/admin/oauth/access_token`;
export const shopifyGraphqlUrl = (shop: string) =>
  `https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

/** The token request's body for the client credentials grant (sent as a form). */
export function shopifyTokenBody(creds: { clientId: string; clientSecret: string }): string {
  return new URLSearchParams({
    grant_type: "client_credentials",
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
  }).toString();
}

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(record) : []);
const text = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const whole = (v: unknown) => {
  const n = Number(text(v));
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/** Parses the token answer: the token and how many seconds it lasts. */
export function parseShopifyToken(json: unknown): { accessToken: string; expiresIn: number } {
  const body = record(json);
  const accessToken = text(body.access_token);
  if (!accessToken) throw new Error("Shopify sent no access token.");
  const expiresIn = whole(body.expires_in);
  return { accessToken, expiresIn: expiresIn > 0 ? expiresIn : 3600 };
}

/** What the connection is checked with: the store, and what the app may read. */
export const SHOPIFY_SHOP_QUERY = `query BookalyzeShop {
  shop { name currencyCode myshopifyDomain }
  currentAppInstallation { accessScopes { handle } }
}`;

export type ShopifyShop = { name: string; currency: string; shop: string; scopes: string[] };

export function parseShopifyShop(data: unknown): ShopifyShop {
  const body = record(data);
  const shop = record(body.shop);
  const name = text(shop.name);
  const currency = text(shop.currencyCode).toUpperCase();
  if (!name || !/^[A-Z]{3}$/.test(currency)) throw new Error("Unexpected response from Shopify.");
  return {
    name,
    currency,
    shop: text(shop.myshopifyDomain),
    scopes: list(record(body.currentAppInstallation).accessScopes)
      .map((s) => text(s.handle))
      .filter(Boolean),
  };
}

/** What the app must be allowed, and what it's the poorer without. */
export function shopifyAccess(scopes: readonly string[]): {
  orders: boolean;
  /** Without it Shopify only shows the last 60 days of orders. */
  allOrders: boolean;
} {
  const has = (s: string) => scopes.includes(s);
  const orders = has("read_orders") || has("write_orders");
  return { orders, allOrders: orders && has("read_all_orders") };
}

/**
 * Orders a page: few enough that a page stays under Shopify's cost limit for one query (1,000
 * points) with its lines. The sync halves it if Shopify still says a page costs too much.
 */
export const SHOPIFY_ORDERS_PAGE = 12;
export const SHOPIFY_LINES_PAGE = 30;

const MONEY = "{ shopMoney { amount currencyCode } }";
const LINE_FIELDS = `id sku name quantity unfulfilledQuantity nonFulfillableQuantity
        originalTotalSet ${MONEY}
        totalDiscountSet ${MONEY}
        discountAllocations { allocatedAmountSet ${MONEY} }
        taxLines { priceSet ${MONEY} }`;

/**
 * One page of orders, oldest change first. Variables: `q` (the search), `first`, `cursor`. An
 * order's refunds are only counted here (`totalRefundedSet`); their lines are read one order at
 * a time (`SHOPIFY_REFUNDS_QUERY`), since few orders have any.
 */
export const SHOPIFY_ORDERS_QUERY = `query BookalyzeOrders($q: String!, $first: Int!, $cursor: String, $sort: OrderSortKeys!) {
  orders(first: $first, after: $cursor, query: $q, sortKey: $sort) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id legacyResourceId name test
      createdAt updatedAt cancelledAt
      displayFinancialStatus displayFulfillmentStatus
      taxesIncluded
      totalPriceSet ${MONEY}
      totalShippingPriceSet ${MONEY}
      totalDiscountsSet ${MONEY}
      totalTaxSet ${MONEY}
      totalRefundedSet ${MONEY}
      shippingAddress { countryCodeV2 provinceCode }
      lineItems(first: ${SHOPIFY_LINES_PAGE}) {
        pageInfo { hasNextPage endCursor }
        nodes {
        ${LINE_FIELDS}
        }
      }
    }
  }
}`;

/** The rest of a long order's lines. Variables: `id` (the order's gid), `cursor`. */
export const SHOPIFY_LINES_QUERY = `query BookalyzeOrderLines($id: ID!, $cursor: String) {
  order(id: $id) {
    lineItems(first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        ${LINE_FIELDS}
      }
    }
  }
}`;

/** One order's refunds with their lines. Variable: `id` (the order's gid). */
export const SHOPIFY_REFUNDS_QUERY = `query BookalyzeOrderRefunds($id: ID!) {
  order(id: $id) {
    refunds(first: 10) {
      id legacyResourceId createdAt
      totalRefundedSet ${MONEY}
      refundLineItems(first: 30) {
        nodes {
          quantity
          restockType
          lineItem { sku }
          subtotalSet ${MONEY}
          totalTaxSet ${MONEY}
        }
      }
    }
  }
}`;

/**
 * The search and sort for a window's pages. The first sync asks by creation date (from the
 * start date chosen); later ones by last change, so fulfilled, cancelled and refunded orders
 * are brought up to date.
 */
export function shopifyOrdersSearch(input: { by: "created" | "updated"; after: string }): {
  q: string;
  sort: "CREATED_AT" | "UPDATED_AT";
} {
  const at = new Date(input.after).toISOString().replace(/\.\d{3}Z$/, "Z");
  return input.by === "created"
    ? { q: `created_at:>='${at}'`, sort: "CREATED_AT" }
    : { q: `updated_at:>='${at}'`, sort: "UPDATED_AT" };
}

/** An amount as exact units (0 when missing or unreadable). */
function units(bag: unknown): bigint {
  const s = text(record(record(bag).shopMoney).amount).trim();
  if (!s) return 0n;
  try {
    return parseDecimal(s);
  } catch {
    return 0n;
  }
}
const amount = (n: bigint) => formatDecimal(n);
const instant = (v: unknown): string | null => {
  const d = text(v) ? new Date(text(v)) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
};

/**
 * Shopify's two states (paid? sent?) in the Orders screen's words. Cancelled or voided is
 * Cancelled. Sent wins over paid, since a cash-on-delivery order is sent before it's paid:
 * fulfilled is Shipped, partly fulfilled is Partly shipped. Otherwise it's To ship, unless
 * its payment authorisation ran out unpaid (Pending).
 */
export function shopifyOrderStatus(input: {
  cancelled: boolean;
  financial: string;
  fulfilment: string;
  nothingToShip?: boolean;
}): string {
  const financial = input.financial.toUpperCase();
  const fulfilment = input.fulfilment.toUpperCase();
  if (input.cancelled || financial === "VOIDED" || input.nothingToShip) return "Canceled";
  if (fulfilment === "FULFILLED") return "Shipped";
  if (fulfilment === "PARTIALLY_FULFILLED") return "PartiallyShipped";
  if (financial === "EXPIRED") return "Pending";
  return "Unshipped";
}

/** `open`: units still to ship (not counting any refunded or removed before they shipped). */
type Line = { item: AmazonOrderItem; tax: bigint; open: number };

/** One line. With tax-inclusive prices, the tax is taken out of the price, so prices are before tax like every channel's. */
function parseLine(raw: Record<string, unknown>, index: number, taxesIncluded: boolean): Line {
  const tax = list(raw.taxLines).reduce((n, t) => n + units(t.priceSet), 0n);
  const original = units(raw.originalTotalSet);
  // A discount on the whole order reaches the line as an allocation, not in totalDiscountSet.
  const allocated = list(raw.discountAllocations).reduce(
    (n, a) => n + units(a.allocatedAmountSet),
    0n,
  );
  const own = units(raw.totalDiscountSet);
  const discount = allocated > own ? allocated : own;
  const quantity = Math.max(0, whole(raw.quantity));
  const open = Math.min(quantity, Math.max(0, whole(raw.unfulfilledQuantity)));
  // Units refunded or removed before they shipped: neither shipped nor still to ship. Without
  // this a fully refunded order that never shipped would read as all shipped.
  const dropped = Math.max(0, whole(raw.nonFulfillableQuantity));
  const sku = text(raw.sku).trim();
  return {
    tax,
    open,
    item: {
      itemId: text(raw.id).split("/").pop() || `line-${index + 1}`,
      asin: "",
      sku: sku || null,
      title: text(raw.name) || null,
      quantityOrdered: quantity,
      quantityShipped: Math.max(0, quantity - open - dropped),
      itemPrice: amount(taxesIncluded ? original - tax : original),
      itemTax: amount(tax),
      shippingPrice: null,
      shippingTax: null,
      promotionDiscount: discount > 0n ? amount(discount) : null,
    },
  };
}

/** The lines of a page of `SHOPIFY_LINES_QUERY`, and where the next page starts (null: done). */
export function parseShopifyLinesPage(data: unknown): {
  lines: Record<string, unknown>[];
  next: string | null;
} {
  const connection = record(record(record(data).order).lineItems);
  const info = record(connection.pageInfo);
  return {
    lines: list(connection.nodes),
    next: info.hasNextPage === true ? text(info.endCursor) || null : null,
  };
}

export type ShopifyOrder = {
  order: AmazonOrder;
  items: AmazonOrderItem[];
  /** Shopify's own ID for the order (a gid), for reading its refunds and remaining lines. */
  gid: string;
  hasRefunds: boolean;
  /** Where its lines carry on, when it has more than a page of them. */
  moreLines: string | null;
  /** The lines as Shopify sent them, to finish a long order with (`finishShopifyOrder`). */
  raw: { lines: Record<string, unknown>[]; node: Record<string, unknown> };
};

/** An order from its node and all of its lines. Null: not an order to keep (a test order). */
function buildOrder(
  node: Record<string, unknown>,
  rawLines: Record<string, unknown>[],
  moreLines: string | null,
): ShopifyOrder | null {
  const gid = text(node.id);
  // The number the owner knows it by ("#1001" → "1001"); Shopify's own ID when there's none.
  const orderId = text(node.name).replace(/^#/, "").trim() || text(node.legacyResourceId);
  const purchasedAt = instant(node.createdAt);
  if (!gid || !orderId || !purchasedAt || node.test === true) return null;
  const taxesIncluded = node.taxesIncluded === true;
  const lines = rawLines.map((l, i) => parseLine(l, i, taxesIncluded));
  const items = lines.map((l) => l.item);
  const totalTax = units(node.totalTaxSet);
  const lineTax = lines.reduce((n, l) => n + l.tax, 0n);
  // What's left of the order's tax after its lines is the tax on shipping.
  const shippingTax = totalTax > lineTax ? totalTax - lineTax : 0n;
  const shipping = units(node.totalShippingPriceSet);
  if (shipping !== 0n || shippingTax !== 0n) {
    const net = taxesIncluded && shipping >= shippingTax ? shipping - shippingTax : shipping;
    const first = items[0];
    if (first) {
      first.shippingPrice = amount(net);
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
        shippingPrice: amount(net),
        shippingTax: amount(shippingTax),
        promotionDiscount: null,
      });
    }
  }
  // Whatever of the order's discounts no line carries (an order discount Shopify didn't
  // allocate, or one on shipping) goes on the first line, so the breakdown adds up to the total.
  const lineDiscount = items.reduce(
    (n, i) => n + (i.promotionDiscount ? parseDecimal(i.promotionDiscount) : 0n),
    0n,
  );
  const orderDiscount = units(node.totalDiscountsSet);
  const lead = items[0];
  if (lead && orderDiscount > lineDiscount) {
    const current = lead.promotionDiscount ? parseDecimal(lead.promotionDiscount) : 0n;
    lead.promotionDiscount = amount(current + orderDiscount - lineDiscount);
  }
  const ordered = items.reduce((n, i) => n + i.quantityOrdered, 0);
  const shipped = items.reduce((n, i) => n + i.quantityShipped, 0);
  const open = lines.reduce((n, l) => n + l.open, 0);
  const status = shopifyOrderStatus({
    cancelled: Boolean(text(node.cancelledAt)),
    financial: text(node.displayFinancialStatus),
    fulfilment: text(node.displayFulfillmentStatus),
    // Refunded in full with every unit dropped before any shipped: Shopify keeps the order
    // open, but nothing was or will be sent, so it's a cancelled sale in all but name. (Only
    // when refunded in full: a gift card can't be "fulfilled" either, yet it's a sale.)
    nothingToShip:
      ordered > 0 &&
      shipped === 0 &&
      open === 0 &&
      units(node.totalRefundedSet) > 0n &&
      units(node.totalRefundedSet) >= units(node.totalPriceSet),
  });
  const total = record(record(node.totalPriceSet).shopMoney);
  const currency = text(total.currencyCode).toUpperCase();
  const to = record(node.shippingAddress);
  const country = text(to.countryCodeV2).toUpperCase();
  const province = text(to.provinceCode).toUpperCase();
  return {
    gid,
    hasRefunds: units(node.totalRefundedSet) > 0n,
    moreLines,
    raw: { lines: rawLines, node },
    items,
    order: {
      orderId,
      marketplaceId: "",
      purchasedAt,
      lastUpdatedAt: instant(node.updatedAt) ?? purchasedAt,
      status,
      fulfillment: "merchant",
      currency: /^[A-Z]{3}$/.test(currency) ? currency : null,
      total: amount(units(node.totalPriceSet)),
      itemsShipped: shipped,
      itemsUnshipped: status === "Canceled" ? 0 : open,
      shipCountry: country.length === 2 ? country : null,
      shipRegion: province && province.length <= 10 ? province : null,
      isBusiness: false,
      isPrime: false,
      isReplacement: false,
      earliestDelivery: null,
      latestDelivery: null,
    },
  };
}

/** Parses the `data` of one page of `SHOPIFY_ORDERS_QUERY`. `next` is null on the last page. */
export function parseShopifyOrdersPage(data: unknown): {
  orders: ShopifyOrder[];
  next: string | null;
} {
  const body = record(data);
  if (!("orders" in body)) throw new Error("Unexpected response from Shopify.");
  const connection = record(body.orders);
  const info = record(connection.pageInfo);
  const orders = list(connection.nodes).flatMap((node): ShopifyOrder[] => {
    const lineItems = record(node.lineItems);
    const lineInfo = record(lineItems.pageInfo);
    const more = lineInfo.hasNextPage === true ? text(lineInfo.endCursor) || null : null;
    const order = buildOrder(node, list(lineItems.nodes), more);
    return order ? [order] : [];
  });
  return { orders, next: info.hasNextPage === true ? text(info.endCursor) || null : null };
}

/** A long order again, once the rest of its lines are read. */
export function finishShopifyOrder(
  order: ShopifyOrder,
  moreLines: Record<string, unknown>[],
): ShopifyOrder {
  return buildOrder(order.raw.node, [...order.raw.lines, ...moreLines], null) ?? order;
}

/**
 * Parses the `data` of `SHOPIFY_REFUNDS_QUERY` into refund rows: one a refunded line (its units
 * and its amount with tax), plus one for whatever else the refund gave back (shipping, a
 * goodwill amount); a refund without lines is a single row.
 */
export function parseShopifyRefunds(
  orderId: string,
  currency: string | null,
  data: unknown,
): AmazonRefund[] {
  const order = record(record(data).order);
  if (!("refunds" in order)) throw new Error("Unexpected response from Shopify.");
  return list(order.refunds).flatMap((r): AmazonRefund[] => {
    const id = text(r.legacyResourceId) || text(r.id).split("/").pop() || "";
    const postedAt = instant(r.createdAt);
    if (!id || !postedAt) return [];
    let left = units(r.totalRefundedSet);
    const rows: AmazonRefund[] = [];
    for (const line of list(record(r.refundLineItems).nodes)) {
      const given = units(line.subtotalSet) + units(line.totalTaxSet);
      const quantity = Math.max(0, whole(line.quantity));
      if (given <= 0n && quantity === 0) continue;
      // Never more than the refund itself: goods can come back for less than their price.
      const part = given > left ? left : given < 0n ? 0n : given;
      left -= part;
      rows.push({
        orderId,
        adjustmentId: `${id}-${rows.length + 1}`,
        postedAt,
        sku: text(record(line.lineItem).sku).trim() || null,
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

/** What went wrong, from a GraphQL answer's `errors`: its code (THROTTLED, ACCESS_DENIED…) and words. */
export function shopifyGraphqlError(json: unknown): { code: string; message: string } | null {
  const errors = record(json).errors;
  if (typeof errors === "string") return { code: "", message: errors };
  const first = list(errors)[0];
  if (!first) return null;
  return { code: text(record(first.extensions).code), message: text(first.message) };
}

/**
 * Units a refund put back on the shelf, from the same `data` as `parseShopifyRefunds`: each
 * refunded line Shopify restocked as a return (`RETURN`: it had shipped and came back) is a
 * customer return, so it goes back into stock and its cost comes off cost of goods sold. Lines
 * refunded before they shipped (`CANCEL`) never left stock, and ones not restocked stay sold.
 */
export function parseShopifyRestocks(data: unknown): LedgerEvent[] {
  const order = record(record(data).order);
  if (!("refunds" in order)) throw new Error("Unexpected response from Shopify.");
  return list(order.refunds).flatMap((r): LedgerEvent[] => {
    const id = text(r.legacyResourceId) || text(r.id).split("/").pop() || "";
    const postedAt = instant(r.createdAt);
    if (!id || !postedAt) return [];
    return list(record(r.refundLineItems).nodes).flatMap((line, i): LedgerEvent[] => {
      const sku = text(record(line.lineItem).sku).trim();
      const quantity = Math.max(0, whole(line.quantity));
      if (text(line.restockType) !== "RETURN" || !sku || quantity === 0) return [];
      return [
        {
          date: postedAt.slice(0, 10),
          sku,
          fnsku: null,
          asin: null,
          title: null,
          eventType: "CustomerReturns",
          referenceId: id,
          quantity,
          fulfillmentCenter: null,
          disposition: "SELLABLE",
          reason: "Restocked with a refund",
          country: null,
          key: `shopify-restock:${id}:${i + 1}`,
        },
      ];
    });
  });
}
