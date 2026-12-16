import "server-only";
import {
  WEBSITE_ORDER_LIMITS,
  WEBSITE_ORDER_PAID,
  WEBSITE_ORDER_STATUSES,
  WEBSITE_PAYMENT_METHODS,
} from "@bookalyze/core";

/**
 * The Orders API in the OpenAPI document (apps/marketing/src/content/developers/orders-api.md). Its order isn't a zod schema
 * (core `checkWebsiteOrder` gives the docs' exact messages), so its JSON Schema is written here,
 * with the docs' example order.
 */

const amount = {
  type: "string",
  pattern: "^\\d{1,15}(\\.\\d{1,4})?$",
  description:
    'A decimal string with a dot and up to 4 decimals, such as "1250.00". Never negative.',
  examples: ["27.12"],
};
const time = {
  type: "string",
  format: "date-time",
  description: "ISO 8601 with an offset, such as 2026-12-16T14:30:00Z.",
};
const id = {
  type: "string",
  pattern: "^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$",
  description: "1 to 64 letters, digits, dots, dashes or underscores.",
};
const text = (max: number, description: string) => ({
  type: "string",
  maxLength: max,
  description,
});

const line = {
  type: "object",
  additionalProperties: false,
  required: ["id", "name", "quantity", "subtotal"],
  properties: {
    id: { ...id, description: "Unique within the order, and the same each time you send it." },
    sku: text(WEBSITE_ORDER_LIMITS.sku, "Links the line to a product. Recommended."),
    name: text(WEBSITE_ORDER_LIMITS.name, "The product's name on your site."),
    quantity: { type: "integer", minimum: 1, description: "Units ordered." },
    quantityShipped: {
      type: "integer",
      minimum: 0,
      description: "Units sent so far. Required when status is partially_shipped.",
    },
    subtotal: {
      ...amount,
      description: "Price × quantity for the whole line, before tax and discounts.",
    },
    discount: { ...amount, description: "Taken off this line only." },
    tax: { ...amount, description: "Tax on the whole line, after discounts." },
  },
};

const order = {
  type: "object",
  additionalProperties: false,
  required: ["placedAt", "status", "currency", "total", "lines"],
  description:
    "The whole order as it stands now. Unknown fields are refused, so no customer details can be sent.",
  properties: {
    orderId: {
      ...id,
      description: "Your order number. In the URL for PUT; in the body in a batch.",
    },
    placedAt: { ...time, description: "When the customer placed it." },
    updatedAt: {
      ...time,
      description:
        "When it last changed on your site. The newest copy wins. Left out: the time received.",
    },
    status: { type: "string", enum: [...WEBSITE_ORDER_STATUSES] },
    currency: { type: "string", pattern: "^[A-Z]{3}$", description: "ISO 4217, such as CAD." },
    total: {
      ...amount,
      description:
        "What the customer was charged: after discounts, with tax, shipping and fees, before refunds.",
    },
    discount: { ...amount, description: "A discount on the whole order, spread over the lines." },
    lines: { type: "array", minItems: 1, maxItems: WEBSITE_ORDER_LIMITS.lines, items: line },
    shipping: {
      type: "object",
      additionalProperties: false,
      required: ["amount"],
      properties: { amount, tax: amount },
    },
    fees: {
      type: "array",
      maxItems: WEBSITE_ORDER_LIMITS.fees,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "name", "amount"],
        properties: {
          id,
          name: text(WEBSITE_ORDER_LIMITS.label, "Such as Cash on delivery fee."),
          amount,
          tax: amount,
        },
      },
    },
    taxes: {
      type: "array",
      maxItems: WEBSITE_ORDER_LIMITS.taxes,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "rate", "amount"],
        properties: {
          name: text(WEBSITE_ORDER_LIMITS.label, "Such as HST."),
          rate: { type: "string", description: 'The percentage: "13" for 13%.' },
          amount,
        },
      },
    },
    payments: {
      type: "array",
      maxItems: WEBSITE_ORDER_LIMITS.payments,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["method", "amount"],
        properties: {
          method: { type: "string", enum: [...WEBSITE_PAYMENT_METHODS] },
          amount,
          paidAt: time,
          reference: text(
            WEBSITE_ORDER_LIMITS.reference,
            "The processor's ID. Never a card number.",
          ),
        },
      },
    },
    refunds: {
      type: "array",
      maxItems: WEBSITE_ORDER_LIMITS.refunds,
      description: "Every refund so far. One left out is removed.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "refundedAt", "amount"],
        properties: {
          id,
          refundedAt: time,
          amount,
          lines: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["lineId", "quantity", "amount"],
              properties: { lineId: id, quantity: { type: "integer", minimum: 0 }, amount },
            },
          },
        },
      },
    },
    shipTo: {
      type: "object",
      additionalProperties: false,
      required: ["country"],
      properties: {
        country: { type: "string", pattern: "^[A-Za-z]{2}$" },
        region: { type: "string", maxLength: 10 },
      },
    },
    dryRun: { type: "boolean", description: "true checks the order and saves nothing." },
  },
};

const warning = {
  type: "object",
  properties: {
    code: {
      type: "string",
      enum: ["missing_sku", "currency_differs", "total_rounded", "refund_removed"],
    },
    field: { type: ["string", "null"] },
    message: { type: "string" },
  },
};

const result = {
  type: "object",
  properties: {
    orderId: { type: "string" },
    result: { type: "string", enum: ["created", "updated", "unchanged", "skipped", "valid"] },
    reason: { type: ["string", "null"], enum: ["older_copy", "before_start_date", null] },
    id: { type: ["string", "null"], format: "uuid" },
    url: { type: ["string", "null"] },
    updatedAt: { type: ["string", "null"] },
    warnings: { type: "array", items: warning },
  },
};

const data = (schema: object) => ({
  description: "`{ data }`",
  content: { "application/json": { schema: { type: "object", properties: { data: schema } } } },
});

const errors = {
  "400": { description: "The body isn't JSON, or a field is missing, unknown or the wrong type." },
  "401": { description: "Missing, unknown or revoked key." },
  "403": { description: "A read-only personal key, or a plan that keeps orders read-only." },
  "404": { description: "No such order, or this key can't reach this channel." },
  "409": {
    description: "The channel is switched off, or is now a Shopify or WooCommerce channel.",
  },
  "422": {
    description: "The amounts, quantities or refunds don't agree; `details.fields` says why.",
  },
  "429": { description: "Over 300 requests a minute. Wait `Retry-After` seconds." },
};

const channelParams = [
  {
    name: "company",
    in: "path",
    required: true,
    schema: { type: "string" },
    description: "The company's short name in Bookalyze's addresses.",
  },
  {
    name: "channel",
    in: "path",
    required: true,
    schema: { type: "string" },
    description: "The website's address without https:// or www., such as yourshop.com.",
  },
];
const orderIdParam = { name: "orderId", in: "path", required: true, schema: id };
const security = [{ siteKey: [] }, { bearer: [] }];
const tags = ["Website orders"];

/** The Orders API's paths, for openApiDocument(). */
export function siteOrderPaths() {
  const base = "/companies/{company}/channels/{channel}";
  return {
    [base]: {
      get: {
        operationId: "get_website_channel",
        summary: "Check the connection",
        description: "Checks the key and reads the channel's settings.",
        tags,
        security,
        parameters: channelParams,
        responses: {
          "200": data({
            type: "object",
            properties: {
              channel: { type: "string" },
              name: { type: "string" },
              currency: { type: "string" },
              active: { type: "boolean" },
              ordersFrom: { type: ["string", "null"], format: "date" },
              lastReceivedAt: { type: ["string", "null"] },
            },
          }),
          ...errors,
        },
      },
    },
    [`${base}/orders/{orderId}`]: {
      put: {
        operationId: "save_website_order",
        summary: "Create or replace an order",
        description:
          "Send the whole order whenever it changes. The same order number sent again is the same order; the newest `updatedAt` wins.",
        tags,
        security,
        parameters: [...channelParams, orderIdParam],
        requestBody: {
          required: true,
          content: { "application/json": { schema: order, example: WEBSITE_ORDER_PAID } },
        },
        responses: { "200": data(result), ...errors },
      },
      get: {
        operationId: "get_website_order",
        summary: "Get an order",
        description: "The order as last sent, with Bookalyze's id and url.",
        tags,
        security,
        parameters: [...channelParams, orderIdParam],
        responses: {
          "200": data({
            type: "object",
            properties: { id: { type: "string" }, url: { type: "string" }, order },
          }),
          ...errors,
        },
      },
    },
    [`${base}/orders/batch`]: {
      post: {
        operationId: "save_website_orders",
        summary: "Send up to 100 orders",
        description:
          "Each order is saved on its own, so one bad order doesn't stop the rest. Always 200: check `failed`.",
        tags,
        security,
        parameters: channelParams,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["orders"],
                properties: {
                  orders: {
                    type: "array",
                    minItems: 1,
                    maxItems: 100,
                    items: { ...order, required: ["orderId", ...order.required] },
                  },
                  dryRun: { type: "boolean" },
                },
              },
              example: { orders: [{ orderId: "1042", ...WEBSITE_ORDER_PAID }] },
            },
          },
        },
        responses: {
          "200": data({
            type: "object",
            properties: {
              received: { type: "integer" },
              saved: { type: "integer" },
              unchanged: { type: "integer" },
              skipped: { type: "integer" },
              failed: { type: "integer" },
              results: { type: "array", items: result },
            },
          }),
          ...errors,
        },
      },
    },
    [`${base}/orders`]: {
      get: {
        operationId: "list_website_orders",
        summary: "List orders",
        description:
          "Orders sent through this API, oldest first by placedAt, with the count for paging.",
        tags,
        security,
        parameters: [
          ...channelParams,
          { name: "placedFrom", in: "query", schema: time },
          { name: "placedBefore", in: "query", schema: time },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 500, default: 100 },
          },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
        ],
        responses: {
          "200": data({
            type: "object",
            properties: {
              count: { type: "integer" },
              orders: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    orderId: { type: "string" },
                    status: { type: "string" },
                    currency: { type: "string" },
                    total: { type: "string" },
                    refunded: { type: "string" },
                    placedAt: { type: "string" },
                    updatedAt: { type: "string" },
                  },
                },
              },
            },
          }),
          ...errors,
        },
      },
    },
  };
}
