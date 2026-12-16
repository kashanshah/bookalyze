import { describe, expect, it } from "vitest";
import {
  checkWebsiteOrder,
  removedRefunds,
  sameWebsiteOrder,
  spreadOrderDiscount,
  type WebsiteOrder,
  websiteOrderOut,
  websiteOrderRows,
} from "../commerce/website-orders";
import {
  WEBSITE_ORDER_PAID,
  WEBSITE_ORDER_REFUNDED,
  WEBSITE_ORDER_SHIPPED,
} from "../commerce/website-orders.examples";

const NOW = new Date("2026-11-22T00:00:00Z");

function ok(raw: unknown, opts: { orderId?: string; channelCurrency?: string } = {}) {
  const r = checkWebsiteOrder(raw, { orderId: "1042", now: NOW, ...opts });
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.fields)}`);
  return r;
}

function refused(raw: unknown, opts: { orderId?: string } = {}) {
  const r = checkWebsiteOrder(raw, { orderId: "1042", now: NOW, ...opts });
  if (r.ok) throw new Error("accepted");
  return r;
}

const MUG = {
  id: "1",
  sku: "MUG-BLUE",
  name: "Blue mug",
  quantity: 1,
  subtotal: "24.00",
  tax: "3.12",
};

describe("checking a website order", () => {
  it("accepts the documented order and keeps it as sent, times in UTC", () => {
    const { order, warnings, dryRun } = ok(WEBSITE_ORDER_PAID);
    expect(warnings).toEqual([]);
    expect(dryRun).toBe(false);
    expect(order.orderId).toBe("1042");
    expect(order.placedAt).toBe("2026-11-16T14:30:00.000Z");
    expect(order.updatedAt).toBe("2026-11-16T14:31:12.000Z");
    expect(order.lines[1]).toEqual({
      id: "2",
      sku: "BOARD-OAK",
      name: "Oak board",
      quantity: 1,
      subtotal: "60.00",
      tax: "7.02",
    });
    expect(order.payments?.[0]?.paidAt).toBe("2026-11-16T14:31:10.000Z");
    expect(ok(WEBSITE_ORDER_REFUNDED).order.refunds?.[0]?.id).toBe("re_1");
  });

  it("gives the documented messages for a badly shaped order", () => {
    const r = refused({
      placedAt: "2026-11-16",
      status: "complete",
      currency: "CAD",
      total: 27.12,
      customerEmail: "sam@example.com",
      lines: [MUG],
    });
    expect(r.status).toBe(400);
    expect(r.fields).toEqual({
      customerEmail: "Unknown field. Bookalyze doesn't take customer details.",
      placedAt: "Use a time with an offset, like 2026-12-16T14:30:00Z.",
      status: "Use pending, paid, partially_shipped, shipped or cancelled.",
      total: 'Send amounts as text, like "27.12".',
    });
  });

  it("refuses unknown fields at every level, so no customer details get in", () => {
    const r = refused({
      ...WEBSITE_ORDER_PAID,
      lines: [{ ...MUG, customerName: "Sam" }],
      shipTo: { country: "CA", postalCode: "M5V 2T6" },
    });
    expect(Object.keys(r.fields).sort()).toEqual(["lines.0.customerName", "shipTo.postalCode"]);
  });

  it("refuses a total that doesn't add up, with the parts' sum (422)", () => {
    const r = refused({
      placedAt: "2026-11-16T18:00:00Z",
      status: "paid",
      currency: "CAD",
      total: "37.12",
      lines: [MUG],
    });
    expect(r.status).toBe(422);
    expect(r.fields).toEqual({
      total:
        "The parts add up to 27.12, not 37.12. subtotal is for the whole line (price × quantity).",
    });
    // A unit price sent as the subtotal is the usual cause.
    const twice = refused({
      placedAt: "2026-11-16T18:00:00Z",
      status: "paid",
      currency: "CAD",
      total: "54.24",
      lines: [{ ...MUG, quantity: 2 }],
    });
    expect(twice.fields.total).toMatch(/^The parts add up to 27.12, not 54.24\./);
  });

  it("keeps a total within 5 smallest units as rounding, with a warning", () => {
    const { order, warnings } = ok({
      placedAt: "2026-11-16T18:00:00Z",
      status: "paid",
      currency: "CAD",
      total: "27.15",
      lines: [MUG],
    });
    expect(order.total).toBe("27.15");
    expect(warnings).toEqual([
      {
        code: "total_rounded",
        field: "total",
        message: "The parts add up to 27.12. 27.15 was kept, as rounding.",
      },
    ]);
    expect(
      refused({
        placedAt: "2026-11-16T18:00:00Z",
        status: "paid",
        currency: "CAD",
        total: "27.18",
        lines: [MUG],
      }).status,
    ).toBe(422);
  });

  it("measures rounding in the currency's own smallest unit", () => {
    const yen = { id: "1", sku: "TEA", name: "Tea", quantity: 1, subtotal: "1500", tax: "150" };
    const base = {
      placedAt: "2026-11-16T18:00:00Z",
      status: "paid",
      currency: "JPY",
      lines: [yen],
    };
    expect(ok({ ...base, total: "1655" }).warnings[0]?.code).toBe("total_rounded");
    expect(refused({ ...base, total: "1656" }).fields.total).toBe(
      "The parts add up to 1650, not 1656. subtotal is for the whole line (price × quantity).",
    );
  });

  it("checks the tax breakdown against the tax on lines, shipping and fees", () => {
    const r = refused({
      ...WEBSITE_ORDER_PAID,
      taxes: [{ name: "HST", rate: "13", amount: "12.64" }],
    });
    expect(r.fields).toEqual({
      taxes: "The rates add up to 12.64, but the lines, shipping and fees have 13.94 of tax.",
    });
  });

  it("refuses refunds that give back more than was charged or ordered", () => {
    const more = refused({
      ...WEBSITE_ORDER_SHIPPED,
      refunds: [{ id: "re_1", refundedAt: "2026-11-21T10:00:00Z", amount: "130.00" }],
    });
    expect(more.fields.refunds).toBe(
      "The refunds add up to 130.00, more than the order's total of 121.14.",
    );
    const units = refused({
      ...WEBSITE_ORDER_SHIPPED,
      refunds: [
        {
          id: "re_1",
          refundedAt: "2026-11-21T10:00:00Z",
          amount: "30.00",
          lines: [{ lineId: "2", quantity: 2, amount: "30.00" }],
        },
      ],
    });
    expect(units.fields.refunds).toBe("Line 2 has 2 units refunded, but only 1 were ordered.");
    const unknown = refused({
      ...WEBSITE_ORDER_SHIPPED,
      refunds: [
        {
          id: "re_1",
          refundedAt: "2026-11-21T10:00:00Z",
          amount: "5.00",
          lines: [{ lineId: "9", quantity: 1, amount: "5.00" }],
        },
      ],
    });
    expect(unknown.fields["refunds.0.lines.0.lineId"]).toBe("The order has no line 9.");
  });

  it("refuses a copy from the future, but allows 10 minutes of clock drift", () => {
    const at = (iso: string) => ({ ...WEBSITE_ORDER_PAID, updatedAt: iso });
    expect(ok(at("2026-11-22T00:09:00Z")).order.updatedAt).toBe("2026-11-22T00:09:00.000Z");
    expect(refused(at("2026-11-22T00:11:00Z")).fields.updatedAt).toMatch(/10 minutes ahead/);
  });

  it("uses the time it arrives when updatedAt is left out", () => {
    const { updatedAt: _, ...rest } = WEBSITE_ORDER_PAID;
    expect(ok(rest).order.updatedAt).toBe(NOW.toISOString());
  });

  it("takes the order number from the address and refuses a different one in the body", () => {
    expect(refused({ ...WEBSITE_ORDER_PAID, orderId: "1043" }).fields.orderId).toBe(
      "The address says 1042. Send the same number in both.",
    );
    expect(ok({ ...WEBSITE_ORDER_PAID, orderId: "1042" }).order.orderId).toBe("1042");
    // In a batch the order carries its own number.
    const batch = checkWebsiteOrder({ ...WEBSITE_ORDER_PAID }, { now: NOW });
    expect(batch.ok ? null : batch.fields.orderId).toBe("Required.");
    expect(refused(WEBSITE_ORDER_PAID, { orderId: "#1042" }).fields.orderId).toMatch(
      /^Use 1 to 64/,
    );
  });

  it("refuses amounts that aren't plain decimal text", () => {
    const line = (subtotal: unknown) =>
      refused({ ...WEBSITE_ORDER_PAID, lines: [{ ...MUG, subtotal }] }).fields["lines.0.subtotal"];
    expect(line("1,250.00")).toMatch(/no commas or symbols/);
    expect(line("$24")).toMatch(/no commas or symbols/);
    expect(line("24.123456")).toMatch(/up to 4 decimals/);
    expect(line("-24.00")).toBe("Amounts are never negative, refunds included.");
    expect(line(24)).toBe('Send amounts as text, like "24.00".');
  });

  it("refuses what looks like a card number in a payment reference", () => {
    const r = refused({
      ...WEBSITE_ORDER_PAID,
      payments: [{ method: "card", amount: "121.14", reference: "4242 4242 4242 4242" }],
    });
    expect(r.fields["payments.0.reference"]).toMatch(/card number/);
  });

  it("needs quantityShipped on a partly shipped order, and keeps it only there", () => {
    const lines = WEBSITE_ORDER_PAID.lines;
    expect(
      refused({ ...WEBSITE_ORDER_PAID, status: "partially_shipped" }).fields[
        "lines.0.quantityShipped"
      ],
    ).toBe("Required when status is partially_shipped.");
    const partly = ok({
      ...WEBSITE_ORDER_PAID,
      status: "partially_shipped",
      lines: [
        { ...lines[0], quantityShipped: 1 },
        { ...lines[1], quantityShipped: 0 },
      ],
    });
    expect(partly.order.lines.map((l) => l.quantityShipped)).toEqual([1, 0]);
    const paid = ok({
      ...WEBSITE_ORDER_PAID,
      lines: [{ ...lines[0], quantityShipped: 2 }, lines[1]],
    });
    expect(paid.order.lines[0]?.quantityShipped).toBeUndefined();
  });

  it("warns about lines without a SKU and another currency, and still accepts the order", () => {
    const { warnings } = ok(
      {
        placedAt: "2026-11-16T18:00:00Z",
        status: "paid",
        currency: "USD",
        total: "27.12",
        lines: [{ ...MUG, sku: undefined }],
      },
      { channelCurrency: "CAD" },
    );
    expect(warnings.map((w) => [w.code, w.field])).toEqual([
      ["missing_sku", "lines.0.sku"],
      ["currency_differs", "currency"],
    ]);
    expect(warnings[0]?.message).toBe(
      "Line 1 has no SKU, so it can't count toward stock or cost of goods sold.",
    );
  });

  it("reads dryRun and leaves it out of the order", () => {
    const r = ok({ ...WEBSITE_ORDER_PAID, dryRun: true });
    expect(r.dryRun).toBe(true);
    expect("dryRun" in r.order).toBe(false);
  });
});

describe("spreading the order's discount", () => {
  it("splits by what each line is worth, exactly, with the remainder on the last line", () => {
    const shares = spreadOrderDiscount({
      discount: "10.00",
      lines: [
        { id: "a", name: "A", quantity: 1, subtotal: "10.00" },
        { id: "b", name: "B", quantity: 1, subtotal: "10.00" },
        { id: "c", name: "C", quantity: 1, subtotal: "10.00" },
      ],
    });
    expect(shares).toEqual([33333n, 33333n, 33334n]);
    expect(shares.reduce((a, b) => a + b, 0n)).toBe(100000n);
  });

  it("gives nothing to a free line", () => {
    expect(
      spreadOrderDiscount({
        discount: "5.00",
        lines: [
          { id: "a", name: "A", quantity: 1, subtotal: "20.00" },
          { id: "b", name: "B", quantity: 1, subtotal: "0" },
        ],
      }),
    ).toEqual([50000n, 0n]);
  });
});

describe("turning a website order into order rows", () => {
  const paid = ok(WEBSITE_ORDER_PAID).order;

  it("maps the order and its statuses", () => {
    const { order } = websiteOrderRows(paid);
    expect(order).toMatchObject({
      orderId: "1042",
      purchasedAt: "2026-11-16T14:30:00.000Z",
      lastUpdatedAt: "2026-11-16T14:31:12.000Z",
      status: "Unshipped",
      fulfillment: "merchant",
      currency: "CAD",
      total: "121.1400",
      itemsShipped: 0,
      itemsUnshipped: 3,
      shipCountry: "CA",
      shipRegion: "ON",
    });
    const status = (s: WebsiteOrder["status"]) =>
      websiteOrderRows({ ...paid, status: s }).order.status;
    expect(
      ["pending", "paid", "partially_shipped", "shipped", "cancelled"].map((s) =>
        status(s as WebsiteOrder["status"]),
      ),
    ).toEqual(["Pending", "Unshipped", "PartiallyShipped", "Shipped", "Canceled"]);
  });

  it("puts each line's share of the order discount on it and shipping on the first line", () => {
    const { items } = websiteOrderRows(paid);
    expect(items).toEqual([
      {
        itemId: "line:1",
        asin: "",
        sku: "MUG-BLUE",
        title: "Blue mug",
        quantityOrdered: 2,
        quantityShipped: 0,
        itemPrice: "48.0000",
        itemTax: "5.6200",
        shippingPrice: "10.0000",
        shippingTax: "1.3000",
        promotionDiscount: "4.8000",
      },
      {
        itemId: "line:2",
        asin: "",
        sku: "BOARD-OAK",
        title: "Oak board",
        quantityOrdered: 1,
        quantityShipped: 0,
        itemPrice: "60.0000",
        itemTax: "7.0200",
        shippingPrice: null,
        shippingTax: null,
        promotionDiscount: "6.0000",
      },
    ]);
  });

  it("counts shipped units", () => {
    const shipped = websiteOrderRows(ok(WEBSITE_ORDER_SHIPPED).order);
    expect(shipped.items.map((i) => i.quantityShipped)).toEqual([2, 1]);
    expect(shipped.order).toMatchObject({ itemsShipped: 3, itemsUnshipped: 0 });
    const cancelled = websiteOrderRows({ ...paid, status: "cancelled" });
    expect(cancelled.order).toMatchObject({ itemsShipped: 0, itemsUnshipped: 0 });
  });

  it("makes fees lines with no units", () => {
    const { items } = websiteOrderRows({
      ...paid,
      total: "126.79",
      fees: [{ id: "gift", name: "Gift wrap", amount: "5.00", tax: "0.65" }],
    });
    expect(items[2]).toMatchObject({
      itemId: "fee:gift",
      sku: null,
      title: "Gift wrap",
      quantityOrdered: 0,
      itemPrice: "5.0000",
      itemTax: "0.6500",
    });
  });

  it("gives refunds one row per refunded line plus one for the rest", () => {
    const { refunds } = websiteOrderRows(ok(WEBSITE_ORDER_REFUNDED).order);
    expect(refunds).toEqual([
      {
        orderId: "1042",
        adjustmentId: "re_1:1",
        postedAt: "2026-11-21T10:14:50.000Z",
        sku: "MUG-BLUE",
        quantity: 1,
        amount: "24.4100",
        currency: "CAD",
      },
    ]);
    const partial = websiteOrderRows({
      ...paid,
      refunds: [
        {
          id: "re_2",
          refundedAt: "2026-11-21T10:00:00.000Z",
          amount: "30.00",
          lines: [{ lineId: "2", quantity: 1, amount: "25.00" }],
        },
        { id: "re_3", refundedAt: "2026-11-22T10:00:00.000Z", amount: "2.00" },
      ],
    }).refunds;
    expect(partial.map((r) => [r.adjustmentId, r.sku, r.quantity, r.amount])).toEqual([
      ["re_2:2", "BOARD-OAK", 1, "25.0000"],
      ["re_2", null, 0, "5.0000"],
      ["re_3", null, 0, "2.0000"],
    ]);
  });
});

describe("comparing copies", () => {
  it("sees the same order whatever the key order", () => {
    const a = ok(WEBSITE_ORDER_PAID).order;
    const reversed = Object.fromEntries(Object.entries(a).reverse()) as WebsiteOrder;
    expect(Object.keys(reversed)[0]).not.toBe(Object.keys(a)[0]);
    expect(sameWebsiteOrder(a, reversed)).toBe(true);
    expect(sameWebsiteOrder(a, { ...a, status: "shipped" })).toBe(false);
  });

  it("names refunds a newer copy left out", () => {
    const refunded = ok(WEBSITE_ORDER_REFUNDED).order;
    const shipped = ok(WEBSITE_ORDER_SHIPPED).order;
    expect(removedRefunds(refunded, shipped)).toEqual(["re_1"]);
    expect(removedRefunds(shipped, refunded)).toEqual([]);
    expect(removedRefunds(null, refunded)).toEqual([]);
  });
});

describe("an order read back", () => {
  it("has its fields in the documented order, however they were stored", () => {
    const order = ok(WEBSITE_ORDER_REFUNDED).order;
    const shuffled = JSON.parse(
      JSON.stringify(order, (_k, v) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
          : v,
      ),
    ) as WebsiteOrder;
    const out = websiteOrderOut(shuffled);
    expect(JSON.stringify(out)).toBe(JSON.stringify(order));
  });
});
