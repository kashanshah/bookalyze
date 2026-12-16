import { describe, expect, it } from "vitest";
import {
  finishShopifyOrder,
  parseShopifyCredentials,
  parseShopifyLinesPage,
  parseShopifyOrdersPage,
  parseShopifyRefunds,
  parseShopifyRestocks,
  parseShopifyShop,
  parseShopifyToken,
  SHOPIFY_API_VERSION,
  shopifyAccess,
  shopifyGraphqlError,
  shopifyGraphqlUrl,
  shopifyOrderStatus,
  shopifyOrdersSearch,
  shopifyShop,
  shopifyTokenBody,
} from "../commerce/shopify";

const money = (amount: string, currencyCode = "CAD") => ({ shopMoney: { amount, currencyCode } });
const line = (over: Record<string, unknown> = {}) => ({
  id: "gid://shopify/LineItem/11",
  sku: "MUG-1",
  name: "Mug - Blue",
  quantity: 2,
  unfulfilledQuantity: 2,
  originalTotalSet: money("40.00"),
  totalDiscountSet: money("4.00"),
  taxLines: [{ priceSet: money("4.68") }],
  ...over,
});
const node = (over: Record<string, unknown> = {}) => ({
  id: "gid://shopify/Order/5001",
  legacyResourceId: "5001",
  name: "#1001",
  test: false,
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-02T08:30:00Z",
  cancelledAt: null,
  displayFinancialStatus: "PAID",
  displayFulfillmentStatus: "UNFULFILLED",
  taxesIncluded: false,
  totalPriceSet: money("51.98"),
  totalShippingPriceSet: money("10.00"),
  totalTaxSet: money("5.98"),
  totalRefundedSet: money("0.00"),
  shippingAddress: { countryCodeV2: "CA", provinceCode: "ON" },
  lineItems: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [line()] },
  ...over,
});
const page = (nodes: unknown[], next: string | null = null) => ({
  orders: { pageInfo: { hasNextPage: Boolean(next), endCursor: next }, nodes },
});

describe("Shopify store address and credentials", () => {
  it("finds the store from what was typed", () => {
    expect(shopifyShop("My-Store")).toBe("my-store.myshopify.com");
    expect(shopifyShop("https://my-store.myshopify.com/admin/orders")).toBe(
      "my-store.myshopify.com",
    );
    expect(shopifyShop("admin.shopify.com/store/my-store/settings")).toBe("my-store.myshopify.com");
    expect(shopifyShop("yourshop.com")).toBeNull();
    expect(shopifyShop("evil.com/x.myshopify.com")).toBeNull();
    expect(shopifyShop("")).toBeNull();
  });

  it("takes a client ID and secret, or an access token", () => {
    const id = "a1b2c3d4".repeat(4);
    expect(
      parseShopifyCredentials({
        shop: "my-store",
        clientId: ` ${id}`,
        clientSecret: "s".repeat(38),
      }),
    ).toEqual({
      shop: "my-store.myshopify.com",
      kind: "client",
      clientId: id,
      clientSecret: "s".repeat(38),
    });
    expect(
      parseShopifyCredentials({ shop: "my-store", accessToken: `shpat_${"0f".repeat(16)}` }),
    ).toMatchObject({ kind: "token" });
    expect(() => parseShopifyCredentials({ shop: "yourshop.com", clientId: id })).toThrow(
      /address/,
    );
    expect(() => parseShopifyCredentials({ shop: "my-store", accessToken: "abc" })).toThrow(
      /token/,
    );
    expect(() => parseShopifyCredentials({ shop: "my-store", clientId: "nope" })).toThrow(
      /Client ID/,
    );
    expect(() => parseShopifyCredentials({ shop: "my-store", clientId: id })).toThrow(
      /Client secret/,
    );
  });

  it("builds the token request and reads its answer", () => {
    const body = new URLSearchParams(shopifyTokenBody({ clientId: "id", clientSecret: "se cret" }));
    expect(body.get("grant_type")).toBe("client_credentials");
    expect(body.get("client_secret")).toBe("se cret");
    expect(shopifyGraphqlUrl("my-store.myshopify.com")).toBe(
      `https://my-store.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    );
    expect(parseShopifyToken({ access_token: "t", expires_in: 86399 })).toEqual({
      accessToken: "t",
      expiresIn: 86399,
    });
    expect(() => parseShopifyToken({ error: "invalid_client" })).toThrow();
  });

  it("reads the store and what the app may see", () => {
    const shop = parseShopifyShop({
      shop: { name: "My Store", currencyCode: "CAD", myshopifyDomain: "my-store.myshopify.com" },
      currentAppInstallation: { accessScopes: [{ handle: "read_orders" }] },
    });
    expect(shop).toMatchObject({ name: "My Store", currency: "CAD", scopes: ["read_orders"] });
    expect(shopifyAccess(shop.scopes)).toEqual({ orders: true, allOrders: false });
    expect(shopifyAccess(["read_orders", "read_all_orders"]).allOrders).toBe(true);
    expect(shopifyAccess(["read_all_orders", "read_products"])).toEqual({
      orders: false,
      allOrders: false,
    });
  });
});

describe("Shopify order search and status", () => {
  it("asks by creation first and by change afterwards", () => {
    expect(shopifyOrdersSearch({ by: "created", after: "2026-12-01T00:00:00.000Z" })).toEqual({
      q: "created_at:>='2026-12-01T00:00:00Z'",
      sort: "CREATED_AT",
    });
    expect(shopifyOrdersSearch({ by: "updated", after: "2026-12-01T00:00:00.000Z" })).toEqual({
      q: "updated_at:>='2026-12-01T00:00:00Z'",
      sort: "UPDATED_AT",
    });
  });

  it("puts sent before paid, and cancelled before both", () => {
    const s = (financial: string, fulfilment: string, cancelled = false) =>
      shopifyOrderStatus({ financial, fulfilment, cancelled });
    expect(s("PAID", "UNFULFILLED")).toBe("Unshipped");
    expect(s("PENDING", "FULFILLED")).toBe("Shipped");
    expect(s("PAID", "PARTIALLY_FULFILLED")).toBe("PartiallyShipped");
    expect(s("PAID", "FULFILLED", true)).toBe("Canceled");
    expect(s("VOIDED", "UNFULFILLED")).toBe("Canceled");
    expect(s("EXPIRED", "UNFULFILLED")).toBe("Pending");
  });
});

describe("Shopify orders", () => {
  it("parses a page: the order's own number, lines, discount, shipping and its tax", () => {
    const { orders, next } = parseShopifyOrdersPage(
      page([node(), node({ id: "gid://shopify/Order/5002", name: "#1002", test: true })], "abc"),
    );
    expect(next).toBe("abc");
    expect(orders).toHaveLength(1);
    const [o] = orders;
    expect(o?.gid).toBe("gid://shopify/Order/5001");
    expect(o?.hasRefunds).toBe(false);
    expect(o?.order).toMatchObject({
      orderId: "1001",
      status: "Unshipped",
      fulfillment: "merchant",
      currency: "CAD",
      total: "51.9800",
      purchasedAt: "2026-12-01T10:00:00.000Z",
      itemsShipped: 0,
      itemsUnshipped: 2,
      shipCountry: "CA",
      shipRegion: "ON",
    });
    expect(o?.items).toHaveLength(1);
    expect(o?.items[0]).toMatchObject({
      itemId: "11",
      sku: "MUG-1",
      quantityOrdered: 2,
      quantityShipped: 0,
      itemPrice: "40.0000",
      itemTax: "4.6800",
      promotionDiscount: "4.0000",
      shippingPrice: "10.0000",
      shippingTax: "1.3000",
    });
  });

  it("takes the tax out of tax-inclusive prices", () => {
    const { orders } = parseShopifyOrdersPage(
      page([
        node({
          taxesIncluded: true,
          totalPriceSet: money("22.60"),
          totalShippingPriceSet: money("0.00"),
          totalTaxSet: money("2.60"),
          displayFulfillmentStatus: "FULFILLED",
          lineItems: {
            pageInfo: { hasNextPage: false },
            nodes: [
              line({
                unfulfilledQuantity: 0,
                originalTotalSet: money("22.60"),
                totalDiscountSet: money("0.00"),
                taxLines: [{ priceSet: money("2.60") }],
              }),
            ],
          },
        }),
      ]),
    );
    expect(orders[0]?.order).toMatchObject({ status: "Shipped", itemsShipped: 2 });
    expect(orders[0]?.items[0]).toMatchObject({
      itemPrice: "20.0000",
      itemTax: "2.6000",
      quantityShipped: 2,
      promotionDiscount: null,
      shippingPrice: null,
    });
  });

  it("keeps a discount on the whole order, so the breakdown adds up to the total", () => {
    // A draft order with a $50 order discount, as Shopify returned it: the line's own
    // totalDiscountSet is 0; the discount is only on the order.
    const plain = (over: Record<string, unknown>) =>
      line({ totalDiscountSet: money("0.00"), taxLines: [], ...over });
    const { orders } = parseShopifyOrdersPage(
      page([
        node({
          totalPriceSet: money("1924.95"),
          totalShippingPriceSet: money("25.00"),
          totalDiscountsSet: money("50.00"),
          totalTaxSet: money("0.00"),
          lineItems: {
            pageInfo: { hasNextPage: false },
            nodes: [
              plain({
                sku: "SNOW-HYD",
                quantity: 2,
                unfulfilledQuantity: 2,
                originalTotalSet: money("1200.00"),
              }),
              plain({
                id: "gid://shopify/LineItem/12",
                sku: "SNOW-LIQ",
                quantity: 1,
                unfulfilledQuantity: 1,
                originalTotalSet: money("749.95"),
              }),
            ],
          },
        }),
      ]),
    );
    const items = orders[0]?.items ?? [];
    expect(items.map((i) => i.promotionDiscount)).toEqual(["50.0000", null]);
    expect(items[0]?.shippingPrice).toBe("25.0000");
  });

  it("reads an order discount from the lines' allocations when Shopify spreads it", () => {
    const { orders } = parseShopifyOrdersPage(
      page([
        node({
          totalDiscountsSet: money("10.00"),
          lineItems: {
            pageInfo: { hasNextPage: false },
            nodes: [
              line({
                totalDiscountSet: money("0.00"),
                discountAllocations: [{ allocatedAmountSet: money("10.00") }],
              }),
            ],
          },
        }),
      ]),
    );
    // Not counted twice: the allocation covers the order's discount.
    expect(orders[0]?.items[0]?.promotionDiscount).toBe("10.0000");
  });

  it("counts units refunded before they shipped as neither shipped nor to ship", () => {
    const refundedLine = (over: Record<string, unknown>) =>
      line({ unfulfilledQuantity: 0, nonFulfillableQuantity: 0, ...over });
    const { orders } = parseShopifyOrdersPage(
      page([
        // Refunded in full before shipping: nothing was or will be sent.
        node({
          totalPriceSet: money("51.98"),
          totalRefundedSet: money("51.98"),
          displayFinancialStatus: "REFUNDED",
          lineItems: {
            pageInfo: { hasNextPage: false },
            nodes: [refundedLine({ nonFulfillableQuantity: 2 })],
          },
        }),
        // One of three refunded before shipping, one shipped, one still to ship.
        node({
          id: "gid://shopify/Order/5002",
          name: "#1002",
          totalRefundedSet: money("20.00"),
          displayFulfillmentStatus: "PARTIALLY_FULFILLED",
          lineItems: {
            pageInfo: { hasNextPage: false },
            nodes: [
              refundedLine({ quantity: 3, unfulfilledQuantity: 1, nonFulfillableQuantity: 1 }),
            ],
          },
        }),
        // A gift card can't be fulfilled, but unrefunded it's still a sale.
        node({
          id: "gid://shopify/Order/5003",
          name: "#1003",
          lineItems: {
            pageInfo: { hasNextPage: false },
            nodes: [refundedLine({ quantity: 1, nonFulfillableQuantity: 1 })],
          },
        }),
      ]),
    );
    expect(orders[0]?.order).toMatchObject({
      status: "Canceled",
      itemsShipped: 0,
      itemsUnshipped: 0,
    });
    expect(orders[1]?.order).toMatchObject({
      status: "PartiallyShipped",
      itemsShipped: 1,
      itemsUnshipped: 1,
    });
    expect(orders[2]?.order.status).toBe("Unshipped");
  });

  it("finishes a long order once the rest of its lines are read", () => {
    const { orders } = parseShopifyOrdersPage(
      page([
        node({
          totalRefundedSet: money("5.00"),
          lineItems: { pageInfo: { hasNextPage: true, endCursor: "L1" }, nodes: [line()] },
        }),
      ]),
    );
    expect(orders[0]?.moreLines).toBe("L1");
    expect(orders[0]?.hasRefunds).toBe(true);
    const more = parseShopifyLinesPage({
      order: {
        lineItems: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [line({ id: "gid://shopify/LineItem/12", sku: null, quantity: 1 })],
        },
      },
    });
    expect(more.next).toBeNull();
    const whole = finishShopifyOrder(orders[0] as (typeof orders)[number], more.lines);
    expect(whole.moreLines).toBeNull();
    expect(whole.items).toHaveLength(2);
    expect(whole.items[1]).toMatchObject({ itemId: "12", sku: null });
    expect(whole.order.itemsUnshipped).toBe(3);
  });

  it("refuses an answer without orders", () => {
    expect(() => parseShopifyOrdersPage({})).toThrow();
  });
});

describe("Shopify restocked refunds", () => {
  it("puts back only shipped units returned to stock", () => {
    const line = (sku: string, quantity: number, restockType: string) => ({
      quantity,
      restockType,
      lineItem: { sku },
      subtotalSet: money("10.00"),
      totalTaxSet: money("0.00"),
    });
    const events = parseShopifyRestocks({
      order: {
        refunds: [
          {
            id: "gid://shopify/Refund/950",
            legacyResourceId: "950",
            createdAt: "2026-12-16T15:00:00Z",
            totalRefundedSet: money("50.00"),
            refundLineItems: {
              nodes: [
                line("SNOW-HYD", 2, "RETURN"),
                line("SNOW-LIQ", 1, "CANCEL"),
                line("SNOW-OXY", 1, "NO_RESTOCK"),
                line("", 1, "RETURN"),
              ],
            },
          },
        ],
      },
    });
    expect(events).toEqual([
      expect.objectContaining({
        date: "2026-12-16",
        sku: "SNOW-HYD",
        eventType: "CustomerReturns",
        quantity: 2,
        referenceId: "950",
        key: "shopify-restock:950:1",
      }),
    ]);
  });
});

describe("Shopify refunds", () => {
  it("makes a row a refunded line and one for the rest", () => {
    const rows = parseShopifyRefunds("1001", "CAD", {
      order: {
        refunds: [
          {
            id: "gid://shopify/Refund/900",
            legacyResourceId: "900",
            createdAt: "2026-12-05T09:00:00Z",
            totalRefundedSet: money("30.34"),
            refundLineItems: {
              nodes: [
                {
                  quantity: 1,
                  lineItem: { sku: "MUG-1" },
                  subtotalSet: money("18.00"),
                  totalTaxSet: money("2.34"),
                },
              ],
            },
          },
          {
            id: "gid://shopify/Refund/901",
            createdAt: "2026-12-06T09:00:00Z",
            totalRefundedSet: money("5.00"),
            refundLineItems: { nodes: [] },
          },
        ],
      },
    });
    expect(rows).toEqual([
      {
        orderId: "1001",
        adjustmentId: "900-1",
        postedAt: "2026-12-05T09:00:00.000Z",
        sku: "MUG-1",
        quantity: 1,
        amount: "20.3400",
        currency: "CAD",
      },
      {
        orderId: "1001",
        adjustmentId: "900",
        postedAt: "2026-12-05T09:00:00.000Z",
        sku: null,
        quantity: 0,
        amount: "10.0000",
        currency: "CAD",
      },
      {
        orderId: "1001",
        adjustmentId: "901",
        postedAt: "2026-12-06T09:00:00.000Z",
        sku: null,
        quantity: 0,
        amount: "5.0000",
        currency: "CAD",
      },
    ]);
  });
});

describe("Shopify errors", () => {
  it("reads a GraphQL error's code", () => {
    expect(
      shopifyGraphqlError({
        errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }],
      }),
    ).toEqual({ code: "THROTTLED", message: "Throttled" });
    expect(shopifyGraphqlError({ errors: "Not Found" })).toEqual({
      code: "",
      message: "Not Found",
    });
    expect(shopifyGraphqlError({ data: {} })).toBeNull();
  });
});
