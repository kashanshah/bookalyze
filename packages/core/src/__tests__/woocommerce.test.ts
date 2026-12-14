import { describe, expect, it } from "vitest";
import {
  parseWooCredentials,
  parseWooOrdersPage,
  parseWooRefunds,
  WOO_WINDOW_MARGIN_MS,
  wooErrorDetail,
  wooOrderStatus,
  wooOrdersQuery,
  wooStoreUrl,
} from "../commerce/woocommerce";

const KEY = `ck_${"a1".repeat(20)}`;
const SECRET = `cs_${"b2".repeat(20)}`;

describe("WooCommerce credentials and address", () => {
  it("accepts a trimmed key pair and says which half is wrong", () => {
    expect(parseWooCredentials({ consumerKey: ` ${KEY} `, consumerSecret: SECRET })).toEqual({
      consumerKey: KEY,
      consumerSecret: SECRET,
    });
    expect(() => parseWooCredentials({ consumerKey: SECRET, consumerSecret: SECRET })).toThrow(
      /ck_/,
    );
    expect(() => parseWooCredentials({ consumerKey: KEY, consumerSecret: "nope" })).toThrow(/cs_/);
  });

  it("finds where WordPress answers, keeping a folder and www", () => {
    expect(wooStoreUrl("example.com")).toBe("https://example.com");
    expect(wooStoreUrl("http://www.example.com/shop/")).toBe("https://www.example.com/shop");
    expect(wooStoreUrl("https://example.com/store/wp-admin/admin.php?page=wc")).toBe(
      "https://example.com/store",
    );
    expect(wooStoreUrl("https://example.com:8443")).toBeNull();
    expect(wooStoreUrl("localhost")).toBeNull();
    expect(wooStoreUrl("192.168.1.10")).toBeNull();
  });
});

describe("WooCommerce order queries", () => {
  it("asks by creation first and by change afterwards, a margin early, oldest ID first", () => {
    const after = "2026-12-01T00:00:00.000Z";
    const early = new Date(new Date(after).getTime() - WOO_WINDOW_MARGIN_MS).toISOString();
    const created = new URLSearchParams(wooOrdersQuery({ by: "created", after, page: 1 }).slice(8));
    expect(created.get("after")).toBe(early);
    expect(created.get("modified_after")).toBeNull();
    expect(created.get("dates_are_gmt")).toBe("true");
    expect(created.get("orderby")).toBe("id");
    expect(created.get("order")).toBe("asc");
    expect(created.get("per_page")).toBe("100");
    const modified = new URLSearchParams(
      wooOrdersQuery({ by: "modified", after, page: 3 }).slice(8),
    );
    expect(modified.get("modified_after")).toBe(early);
    expect(modified.get("after")).toBeNull();
    expect(modified.get("page")).toBe("3");
  });
});

describe("WooCommerce orders", () => {
  it("maps its states to the Orders screen's words", () => {
    expect(wooOrderStatus("pending")).toBe("Pending");
    expect(wooOrderStatus("on-hold")).toBe("Pending");
    expect(wooOrderStatus("processing")).toBe("Unshipped");
    expect(wooOrderStatus("completed")).toBe("Shipped");
    expect(wooOrderStatus("refunded")).toBe("Shipped");
    expect(wooOrderStatus("cancelled")).toBe("Canceled");
    expect(wooOrderStatus("wc-awaiting-pickup")).toBe("Unshipped");
    expect(wooOrderStatus("checkout-draft")).toBeNull();
  });

  it("parses a page: lines before tax, discount, fee, shipping on the first line", () => {
    const [parsed, ...rest] = parseWooOrdersPage([
      {
        id: 727,
        status: "processing",
        currency: "cad",
        date_created_gmt: "2026-12-01T10:00:00",
        date_modified_gmt: "2026-12-02T08:30:00",
        total: "59.8500",
        shipping_total: "10.00",
        shipping_tax: "1.30",
        shipping: { country: "ca", state: "on" },
        line_items: [
          {
            id: 1,
            name: "Mug",
            sku: "MUG-1",
            quantity: 2,
            subtotal: "40.00",
            total: "36.0000",
            total_tax: "4.68",
          },
          {
            id: 2,
            name: "Sticker",
            sku: "",
            product_id: 55,
            variation_id: 0,
            quantity: 1,
            subtotal: "5.00",
            total: "5.0000",
            total_tax: "0.65",
          },
        ],
        fee_lines: [{ id: 9, name: "Cash on delivery", total: "2.0000", total_tax: "0.22" }],
        refunds: [],
      },
      { id: 728, status: "checkout-draft", date_created_gmt: "2026-12-01T11:00:00" },
      { status: "completed" },
    ]);
    expect(rest).toHaveLength(0);
    expect(parsed?.hasRefunds).toBe(false);
    expect(parsed?.order).toMatchObject({
      orderId: "727",
      status: "Unshipped",
      fulfillment: "merchant",
      currency: "CAD",
      total: "59.8500",
      purchasedAt: "2026-12-01T10:00:00.000Z",
      lastUpdatedAt: "2026-12-02T08:30:00.000Z",
      itemsShipped: 0,
      itemsUnshipped: 3,
      shipCountry: "CA",
      shipRegion: "ON",
    });
    expect(parsed?.items).toHaveLength(3);
    expect(parsed?.items[0]).toMatchObject({
      sku: "MUG-1",
      quantityOrdered: 2,
      itemPrice: "40.0000",
      itemTax: "4.6800",
      promotionDiscount: "4.0000",
      shippingPrice: "10.0000",
      shippingTax: "1.3000",
    });
    expect(parsed?.items[1]).toMatchObject({ sku: "#55", promotionDiscount: null });
    expect(parsed?.items[2]).toMatchObject({
      itemId: "fee-9",
      title: "Cash on delivery",
      quantityOrdered: 0,
      itemPrice: "2.0000",
    });
  });

  it("counts a completed order as shipped and notes its refunds", () => {
    const [done] = parseWooOrdersPage([
      {
        id: 9,
        status: "refunded",
        currency: "USD",
        date_created: "2026-11-30T23:00:00",
        total: "20.0000",
        line_items: [{ id: 1, sku: "A", quantity: 2, subtotal: "20.00", total: "20.0000" }],
        refunds: [{ id: 3, total: "-20.00" }],
      },
    ]);
    expect(done?.hasRefunds).toBe(true);
    expect(done?.order).toMatchObject({ status: "Shipped", itemsShipped: 2, itemsUnshipped: 0 });
    expect(done?.items[0]?.quantityShipped).toBe(2);
  });

  it("refuses an answer that isn't a list", () => {
    expect(() => parseWooOrdersPage({ code: "rest_no_route" })).toThrow();
  });
});

describe("WooCommerce refunds", () => {
  it("makes a row a refunded line and one for the rest, all positive", () => {
    const rows = parseWooRefunds("727", "CAD", [
      {
        id: 40,
        date_created_gmt: "2026-12-05T09:00:00",
        amount: "30.0000",
        line_items: [{ id: 7, sku: "MUG-1", quantity: -1, total: "-18.00", total_tax: "-2.34" }],
      },
      { id: 41, date_created_gmt: "2026-12-06T09:00:00", amount: "5.0000", line_items: [] },
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      orderId: "727",
      sku: "MUG-1",
      quantity: 1,
      amount: "20.3400",
      currency: "CAD",
      postedAt: "2026-12-05T09:00:00.000Z",
    });
    expect(rows[1]).toMatchObject({ adjustmentId: "40", sku: null, quantity: 0, amount: "9.6600" });
    expect(rows[2]).toMatchObject({ adjustmentId: "41", amount: "5.0000" });
    expect(new Set(rows.map((r) => r.adjustmentId)).size).toBe(3);
  });
});

describe("WooCommerce errors", () => {
  it("reads the code and message", () => {
    expect(
      wooErrorDetail({ code: "woocommerce_rest_cannot_view", message: "Sorry.", data: {} }),
    ).toEqual({ code: "woocommerce_rest_cannot_view", message: "Sorry." });
    expect(wooErrorDetail("<html>")).toBeNull();
  });
});
