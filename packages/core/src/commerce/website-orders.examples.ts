/**
 * The orders the Orders API docs walk through (apps/marketing/src/content/developers/orders-api.md, "An order's life"), shared by
 * the tests and the API's published examples so the two can't drift apart.
 */

/** Order 1042 when it's paid: two mugs and a board, a 10% coupon, shipping and 13% HST. */
export const WEBSITE_ORDER_PAID = {
  placedAt: "2026-11-16T14:30:00Z",
  updatedAt: "2026-11-16T14:31:12Z",
  status: "paid",
  currency: "CAD",
  total: "121.14",
  discount: "10.80",
  lines: [
    {
      id: "1",
      sku: "MUG-BLUE",
      name: "Blue mug",
      quantity: 2,
      subtotal: "48.00",
      tax: "5.62",
    },
    {
      id: "2",
      sku: "BOARD-OAK",
      name: "Oak board",
      quantity: 1,
      subtotal: "60.00",
      tax: "7.02",
    },
  ],
  shipping: { amount: "10.00", tax: "1.30" },
  taxes: [{ name: "HST", rate: "13", amount: "13.94" }],
  payments: [
    {
      method: "stripe",
      amount: "121.14",
      paidAt: "2026-11-16T14:31:10Z",
      reference: "pi_1234567890",
    },
  ],
  shipTo: { country: "CA", region: "ON" },
};

/** The same order once shipped. */
export const WEBSITE_ORDER_SHIPPED = {
  ...WEBSITE_ORDER_PAID,
  updatedAt: "2026-11-17T16:05:00Z",
  status: "shipped",
};

/** The same order after one mug was refunded (24.00 less 10%, plus 13% tax). */
export const WEBSITE_ORDER_REFUNDED = {
  ...WEBSITE_ORDER_SHIPPED,
  updatedAt: "2026-11-21T10:15:00Z",
  refunds: [
    {
      id: "re_1",
      refundedAt: "2026-11-21T10:14:50Z",
      amount: "24.41",
      lines: [{ lineId: "1", quantity: 1, amount: "24.41" }],
    },
  ],
};
